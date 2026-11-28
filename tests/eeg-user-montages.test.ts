/**
 * The EEG module's side of the user's montages: the previous montage the rotate control returns to, the pinned montages
 * the number hotkeys select, the montages kept for a session, and handing the montages to a recording.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => ({
    listeners: new Set<() => void>(),
    montages: [] as { id: string, pinnedAt: number | null, setup: string, template: { name: string } }[],
}))
vi.mock('#store/userMontages', () => ({
    USER_MONTAGE_PREFIX: 'user:',
    getPinnedUserMontages: () => store.montages.filter(m => m.pinnedAt !== null)
                                               .sort((a, b) => a.pinnedAt! - b.pinnedAt!),
    getUserMontages: () => [...store.montages],
    loadUserMontages: vi.fn(async () => store.montages),
    onUserMontagesChange: (listener: () => void) => {
        store.listeners.add(listener)
        return () => store.listeners.delete(listener)
    },
}))
vi.mock('scoped-event-log', () => ({ Log: { debug: vi.fn(), error: vi.fn(), warn: vi.fn() } }))

import {
    addSessionMontage,
    DRAFT_MONTAGE,
    getPreviousMontage,
    pinnedMontageSlots,
    syncUserMontages,
    watchRecordingMontages,
} from '../src/app/modules/eeg/userMontages'

type Handler = (active: unknown, previous: unknown) => void

/** A recording with the montages of the given names, whose active-montage listener the test can call. */
const recording = (...names: string[]) => {
    let handler = null as Handler | null
    const montages = names.map(name => ({ name, setChannelLayout: vi.fn() }))
    const resource = {
        montages,
        name: 'r',
        onPropertyChange: vi.fn((_prop: string, h: Handler) => {
            handler = h
        }),
        setUserMontages: vi.fn(async (list: { template: { name: string } }[]) => {
            // Stands in for the recording: it gains a montage for every name it was not given before.
            for (const { template } of list) {
                if (!montages.some(m => m.name === template.name)) {
                    montages.push({ name: template.name, setChannelLayout: vi.fn() })
                }
            }
            return {}
        }),
    }
    const switchTo = (to: string | null, from: string | null) => {
        const find = (name: string | null) => name === null ? null : montages.find(m => m.name === name)
        handler?.(find(to), find(from))
    }
    return { montages, resource: resource as never, switchTo }
}

describe("the EEG module's user montages", () => {
    beforeEach(() => {
        store.montages = []
        store.listeners.clear()
    })

    it('remembers the previous montage, but not one the recording opened from or the draft', () => {
        const { resource, switchTo } = recording('rec', 'lon', DRAFT_MONTAGE)
        watchRecordingMontages(resource, 'test', () => ({}) as never)
        // A recording opens on a montage from the raw signals it never showed.
        switchTo('rec', null)
        expect(getPreviousMontage(resource)).toBeUndefined()
        switchTo('lon', 'rec')
        expect(getPreviousMontage(resource)).toBe('rec')
        switchTo(DRAFT_MONTAGE, 'lon')
        switchTo('lon', DRAFT_MONTAGE)
        expect(getPreviousMontage(resource)).toBe('rec')
        // A montage saved from the draft has the one before the draft behind it.
        switchTo(DRAFT_MONTAGE, 'lon')
        switchTo('rec', DRAFT_MONTAGE)
        expect(getPreviousMontage(resource)).toBe('lon')
        // The same montage announced again changes nothing.
        switchTo('rec', 'rec')
        expect(getPreviousMontage(resource)).toBe('lon')
    })

    it('counts the raw signals as a previous montage once they have been shown', () => {
        const { resource, switchTo } = recording('rec')
        watchRecordingMontages(resource, 'test', () => ({}) as never)
        switchTo('rec', null)
        switchTo(null, 'rec')
        switchTo('rec', null)
        expect(getPreviousMontage(resource)).toBeNull()
    })

    it('has nothing to go back to once the previous montage is gone', () => {
        const { montages, resource, switchTo } = recording('rec', 'lon')
        watchRecordingMontages(resource, 'test', () => ({}) as never)
        switchTo('lon', 'rec')
        montages.splice(0, 1)
        expect(getPreviousMontage(resource)).toBeUndefined()
    })

    it("offers the pinned montages the recording has, in the order they were pinned", () => {
        store.montages = [
            { id: 'a', pinnedAt: 2, setup: 's', template: { name: 'user:a' } },
            { id: 'b', pinnedAt: 1, setup: 's', template: { name: 'user:b' } },
            { id: 'c', pinnedAt: null, setup: 's', template: { name: 'user:c' } },
            { id: 'd', pinnedAt: 0, setup: 'other', template: { name: 'user:d' } },
        ]
        const { resource } = recording('user:a', 'user:b', 'user:c')
        expect(pinnedMontageSlots(resource).map(m => m.name)).toEqual(['user:b', 'user:a'])
    })

    it("hands the user's and the session's montages to the recording and lays out the ones it gains", async () => {
        store.montages = [{ id: 'a', pinnedAt: null, setup: 's', template: { name: 'user:a' } }]
        const { montages, resource } = recording('rec')
        const name = addSessionMontage(resource, 's', { name: 'ignored' } as never)
        expect(name).toMatch(/^user:session-\d+$/)
        const layout = { channelSpacing: 1 }
        await syncUserMontages(resource, () => layout as never)
        const given = (resource as { setUserMontages: ReturnType<typeof vi.fn> }).setUserMontages.mock.calls[0][0]
        expect(given.map((m: { template: { name: string } }) => m.template.name)).toEqual(['user:a', name])
        expect(montages[0].setChannelLayout).not.toHaveBeenCalled()
        expect(montages.slice(1).every(m => m.setChannelLayout.mock.calls[0][0] === layout)).toBe(true)
    })

    it('follows the stored montages until it is told to stop', async () => {
        const { resource } = recording('rec')
        const stop = watchRecordingMontages(resource, 'test', () => ({}) as never)
        expect(store.listeners.size).toBe(1)
        stop()
        expect(store.listeners.size).toBe(0)
    })
})
