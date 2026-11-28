/**
 * The user's montages: kept in the browser, merged with the account copy without losing or reviving a montage, and
 * written to the account only on top of the revision read from it.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserMontage, UserMontageDocument } from '../src/store/userMontages'

const settings = vi.hoisted(() => ({ app: { userMontagesBackend: '' } }))
vi.mock('@epicurrents/core', () => ({ SETTINGS: settings }))
vi.mock('scoped-event-log', () => ({ Log: { debug: vi.fn(), error: vi.fn(), warn: vi.fn() } }))

const BACKEND = '/api/v1/user/preferences?scope=viewer-montages'
const STORAGE_KEY = 'epicurrents.montages'

const template = (label = 'Mine') => ({
    description: '',
    groups: [{ channels: [], laterality: '', name: 'g' }],
    label,
    name: 'user:x',
    reference: null,
}) as never

const montage = (id: string, modifiedAt: number, extra: Partial<UserMontage> = {}): UserMontage => ({
    id, modifiedAt, pinnedAt: null, setup: 'default:10-20', template: template(), ...extra,
})

const doc = (montages: UserMontage[], deleted: { at: number, id: string }[] = []): UserMontageDocument => ({
    deleted, montages, version: 1,
})

/** A fresh copy of the module, so its state starts empty. */
const load = async () => {
    vi.resetModules()
    return import('../src/store/userMontages')
}

/** A backend answering a read with `stored` and taking writes at its current revision only. */
const fakeBackend = (stored: UserMontageDocument | Record<string, unknown>) => {
    let revision = 'r1'
    let document = stored
    const puts = [] as { revision: string, settings: UserMontageDocument }[]
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
            const body = JSON.parse(init.body as string)
            puts.push(body)
            if (body.revision !== revision) {
                return new Response('{}', { status: 409 })
            }
            document = body.settings
            revision = `r${puts.length + 1}`
            return new Response(JSON.stringify({ revision, settings: document }), { status: 200 })
        }
        return new Response(JSON.stringify({ revision, settings: document }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    return {
        fetchMock,
        puts,
        /** Change the stored document as another tab would. */
        replace (next: UserMontageDocument) {
            document = next
            revision = `${revision}x`
        },
    }
}

describe('user montages', () => {
    beforeEach(() => {
        window.localStorage.clear()
        settings.app.userMontagesBackend = ''
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    })
    afterEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()
        vi.unstubAllGlobals()
    })

    describe('merging copies', () => {
        it('takes each montage from the copy that changed it last', async () => {
            const { mergeUserMontageDocuments } = await load()
            const merged = mergeUserMontageDocuments(
                doc([montage('a', 1), montage('b', 5)]),
                doc([montage('a', 3, { setup: 'newer' }), montage('c', 2)]),
                10,
            )
            expect(merged.montages.map(m => `${m.id}:${m.modifiedAt}`)).toEqual(['a:3', 'b:5', 'c:2'])
        })

        it('removes a montage deleted after its last change and keeps one changed after its deletion', async () => {
            const { mergeUserMontageDocuments } = await load()
            const merged = mergeUserMontageDocuments(
                doc([montage('a', 1), montage('b', 9)]),
                doc([], [{ at: 5, id: 'a' }, { at: 5, id: 'b' }]),
                10,
            )
            expect(merged.montages.map(m => m.id)).toEqual(['b'])
            expect(merged.deleted).toEqual([{ at: 5, id: 'a' }, { at: 5, id: 'b' }])
        })

        it('drops tombstones past their lifetime', async () => {
            const { mergeUserMontageDocuments } = await load()
            const day = 24*60*60*1000
            const merged = mergeUserMontageDocuments(doc([], [{ at: 0, id: 'old' }]), doc([]), 91*day)
            expect(merged.deleted).toEqual([])
        })
    })

    describe('in the browser', () => {
        it('stores a saved montage and names its template after it', async () => {
            const store = await load()
            await store.loadUserMontages()
            const saved = store.saveUserMontage({ setup: 'default:10-20', template: template() })
            expect('montage' in saved).toBe(true)
            const { montage: made } = saved as { montage: UserMontage }
            expect(made.template.name).toBe(`user:${made.id}`)
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)
            expect(stored.montages.map((m: UserMontage) => m.id)).toEqual([made.id])
            expect(store.getUserMontageStorage()).toEqual({ account: false, browser: true })
        })

        it('reads the stored montages back and tells listeners about changes', async () => {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc([montage('a', 1)])))
            const store = await load()
            const listener = vi.fn()
            store.onUserMontagesChange(listener)
            expect((await store.loadUserMontages()).map(m => m.id)).toEqual(['a'])
            expect(store.deleteUserMontage('a')).toBe(true)
            expect(store.getUserMontages()).toEqual([])
            expect(listener).toHaveBeenCalledTimes(2)
        })

        it('orders pinned montages by when they were pinned', async () => {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc([montage('a', 1), montage('b', 1)])))
            const store = await load()
            await store.loadUserMontages()
            vi.spyOn(Date, 'now').mockReturnValueOnce(100).mockReturnValueOnce(100)
            store.setUserMontagePinned('b', true)
            store.setUserMontagePinned('a', true)
            expect(store.getPinnedUserMontages().map(m => m.id)).toEqual(['b', 'a'])
            expect(store.setUserMontagePinned('a', true)).toBe(false)
            store.setUserMontagePinned('b', false)
            expect(store.getPinnedUserMontages().map(m => m.id)).toEqual(['a'])
        })

        it('refuses a montage that would make the document too large', async () => {
            const store = await load()
            await store.loadUserMontages()
            const big = { ...(template() as object), description: 'x'.repeat(70*1024) } as never
            expect(store.saveUserMontage({ setup: 'default:10-20', template: big })).toHaveProperty('error')
            expect(store.getUserMontages()).toEqual([])
        })

        it('refuses a montage the account would refuse, such as one with a name too long', async () => {
            const store = await load()
            await store.loadUserMontages()
            const saved = store.saveUserMontage({ setup: 'default:10-20', template: template('x'.repeat(1025)) })
            expect(saved).toHaveProperty('error')
            expect(store.saveUserMontage({ setup: 'default:10-20', template: template('x'.repeat(1024)) }))
                .toHaveProperty('montage')
        })

        it('keeps the montages in memory when the browser storage cannot be used', async () => {
            vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
                throw new Error('blocked')
            })
            const store = await load()
            await store.loadUserMontages()
            store.saveUserMontage({ setup: 'default:10-20', template: template() })
            expect(store.getUserMontages()).toHaveLength(1)
            expect(store.getUserMontageStorage().browser).toBe(false)
        })

        it('leaves a stored document of a newer format alone', async () => {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ montages: [montage('a', 1)], version: 2 }))
            const store = await load()
            expect(await store.loadUserMontages()).toEqual([])
            store.saveUserMontage({ setup: 'default:10-20', template: template() })
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!).version).toBe(2)
        })
    })

    describe('in the account', () => {
        beforeEach(() => {
            settings.app.userMontagesBackend = BACKEND
        })

        it('merges the account copy into the browser copy and writes the merge back', async () => {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc([montage('local', 1)])))
            const backend = fakeBackend(doc([montage('remote', 1)]))
            const store = await load()
            expect((await store.loadUserMontages()).map(m => m.id)).toEqual(['local', 'remote'])
            expect(store.getUserMontageStorage()).toEqual({ account: true, browser: true })
            await vi.runAllTimersAsync()
            expect(backend.puts).toHaveLength(1)
            expect(backend.puts[0].revision).toBe('r1')
            expect(backend.puts[0].settings.montages.map(m => m.id)).toEqual(['local', 'remote'])
        })

        it('writes nothing when the account copy already holds everything', async () => {
            const backend = fakeBackend(doc([montage('a', 1)]))
            const store = await load()
            await store.loadUserMontages()
            await vi.runAllTimersAsync()
            expect(backend.puts).toHaveLength(0)
        })

        it('merges and retries a write the account refuses as stale', async () => {
            const backend = fakeBackend(doc([]))
            const store = await load()
            await store.loadUserMontages()
            backend.replace(doc([montage('other-tab', 1)]))
            store.saveUserMontage({ setup: 'default:10-20', template: template() })
            await vi.runAllTimersAsync()
            expect(backend.puts).toHaveLength(2)
            expect(backend.puts[1].settings.montages.map(m => m.id)).toContain('other-tab')
            expect(store.getUserMontages().map(m => m.id)).toContain('other-tab')
        })

        it('keeps the montages in the browser when the account cannot be read', async () => {
            vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
            const store = await load()
            await store.loadUserMontages()
            store.saveUserMontage({ setup: 'default:10-20', template: template() })
            await vi.runAllTimersAsync()
            expect(fetch).toHaveBeenCalledTimes(1)
            expect(store.getUserMontageStorage()).toEqual({ account: false, browser: true })
            expect(store.getUserMontages()).toHaveLength(1)
        })

        it('never overwrites an account document of a newer format', async () => {
            const backend = fakeBackend({ montages: [], version: 2 })
            const store = await load()
            await store.loadUserMontages()
            store.saveUserMontage({ setup: 'default:10-20', template: template() })
            await vi.runAllTimersAsync()
            expect(backend.puts).toHaveLength(0)
            expect(store.getUserMontageStorage().account).toBe(false)
        })
    })
})
