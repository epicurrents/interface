/**
 * The montages a user has defined, kept in this browser first and mirrored to the user's account when the host names a
 * backend for them.
 *
 * Saving a montage is something the user asks for explicitly, so the browser copy is written to local storage whether
 * or not the user has opted into the settings cookie. Where local storage is unavailable, as in some private windows,
 * the montages live in memory for the session and {@link getUserMontageStorage} says so.
 *
 * The montages are held as one versioned document. Each montage carries the time it was last changed, and a deleted
 * montage leaves a dated tombstone behind for a while, so two copies of the document — the browser's and the account's,
 * or two tabs writing to the account — merge without losing a montage or bringing a deleted one back. A write to the
 * account names the revision it was based on; one the account refuses as stale is answered by reading the account copy
 * again, merging and retrying.
 *
 * As with the settings mirror, failures of the account copy are logged and otherwise ignored, and nothing is written to
 * the account before it has been read.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { SETTINGS } from '@epicurrents/core'
import type { BiosignalMontageGroupedTemplate } from '@epicurrents/core/types'
import { Log } from 'scoped-event-log'
import { jsonWriteHeaders, timeoutSignal } from './accountRequests'

const SCOPE = 'user-montages'

/** Format version of the document; a document of a newer version is left untouched. */
export const USER_MONTAGE_DOCUMENT_VERSION = 1
/** Prefix of the name a user montage has on a recording, followed by its id. */
export const USER_MONTAGE_PREFIX = 'user:'
/** Local storage key of the browser copy. */
const STORAGE_KEY = 'epicurrents.montages'
/**
 * The shape the account takes a document in: its size, how deep it nests, how many items a list or an object holds and
 * how long a string or a key is. The browser copy is held to the same, since a document the account refuses would keep
 * every later write from reaching it.
 */
const MAX_DOCUMENT_BYTES = 64*1024
const MAX_DOCUMENT_DEPTH = 10
const MAX_DOCUMENT_ITEMS = 1000
const MAX_STRING_LENGTH = 1024
const MAX_KEY_LENGTH = 128
/** How long a tombstone is kept, long enough for every copy that still holds the montage to have synced. */
const TOMBSTONE_LIFETIME_MS = 90*24*60*60*1000
/** Milliseconds to wait for further changes before writing to the account. */
const SAVE_DEBOUNCE_MS = 1_000
/** How many times a write the account refuses as stale is merged and retried before it is given up. */
const MAX_CONFLICT_RETRIES = 3

/** A montage a user has defined. */
export type UserMontage = {
    /** Random identifier; the montage is named `user:<id>` on a recording. */
    id: string
    /** Milliseconds since the epoch when the montage was last changed; the later copy wins a merge. */
    modifiedAt: number
    /** When the montage was pinned to the top of the montage menu, or null if it is not; pins are ordered by it. */
    pinnedAt: number | null
    /** Name of the setup the montage is for. */
    setup: string
    /** The montage's grouped template, named `user:<id>`. */
    template: BiosignalMontageGroupedTemplate
}
/** The stored form of a user's montages. */
export type UserMontageDocument = {
    /** Montages deleted within the tombstone lifetime, with the time of deletion. */
    deleted: { at: number, id: string }[]
    montages: UserMontage[]
    version: typeof USER_MONTAGE_DOCUMENT_VERSION
}
/** Where the user's montages are kept. */
export type UserMontageStorage = {
    /** Mirrored to the user's account. */
    account: boolean
    /** Kept in this browser beyond the session. */
    browser: boolean
}

const emptyDocument = (): UserMontageDocument => ({ deleted: [], montages: [], version: USER_MONTAGE_DOCUMENT_VERSION })

/** The current document, the browser and account copies merged. */
let current = emptyDocument()
/** The account's revision of the document as last read or written, or null until it has been read. */
let accountRevision = null as string | null
/** Whether the account holds a document of a newer format, which this client must not overwrite. */
let accountForeign = false
/** Whether local storage could be read and written. */
let browserAvailable = true
/** The load in progress or done, so that every caller waits for the same one. */
let loading = null as Promise<UserMontage[]> | null
let saveTimer = null as ReturnType<typeof setTimeout> | null
const listeners = new Set<() => void>()

const isRecord = (value: unknown): value is Record<string, unknown> => {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Read a document from storage, dropping entries that are not montages. A document of a newer format is returned as
 * null, since what it holds cannot be read and must not be overwritten.
 */
const parseDocument = (raw: unknown): UserMontageDocument | null => {
    if (!isRecord(raw)) {
        return emptyDocument()
    }
    if (typeof raw.version === 'number' && raw.version > USER_MONTAGE_DOCUMENT_VERSION) {
        return null
    }
    const montages = (Array.isArray(raw.montages) ? raw.montages : []).filter((m): m is UserMontage => {
        return isRecord(m) && typeof m.id === 'string' && !!m.id && typeof m.modifiedAt === 'number'
               && typeof m.setup === 'string' && isRecord(m.template)
    }).map(m => ({ ...m, pinnedAt: typeof m.pinnedAt === 'number' ? m.pinnedAt : null }))
    const deleted = (Array.isArray(raw.deleted) ? raw.deleted : []).filter((d): d is { at: number, id: string } => {
        return isRecord(d) && typeof d.id === 'string' && typeof d.at === 'number'
    })
    return { deleted, montages, version: USER_MONTAGE_DOCUMENT_VERSION }
}

/**
 * Merge two copies of the document. A montage present in both is taken from the copy that changed it last, a tombstone
 * removes every version of its montage changed before the deletion, and tombstones past their lifetime are dropped.
 * @param a - One copy.
 * @param b - The other copy.
 * @param now - The current time in milliseconds, for pruning tombstones.
 * @returns The merged document, montages in the order they first appear in `a` and then `b`.
 */
export const mergeUserMontageDocuments = (
    a: UserMontageDocument,
    b: UserMontageDocument,
    now = Date.now(),
): UserMontageDocument => {
    const deletedAt = new Map<string, number>()
    for (const { at, id } of [...a.deleted, ...b.deleted]) {
        if (now - at <= TOMBSTONE_LIFETIME_MS) {
            deletedAt.set(id, Math.max(at, deletedAt.get(id) ?? 0))
        }
    }
    const montages = new Map<string, UserMontage>()
    for (const montage of [...a.montages, ...b.montages]) {
        const known = montages.get(montage.id)
        if (!known || montage.modifiedAt > known.modifiedAt) {
            montages.set(montage.id, montage)
        }
    }
    for (const [id, montage] of montages) {
        const at = deletedAt.get(id)
        if (at !== undefined && at >= montage.modifiedAt) {
            montages.delete(id)
        }
    }
    return {
        deleted: [...deletedAt].map(([id, at]) => ({ at, id })),
        montages: [...montages.values()],
        version: USER_MONTAGE_DOCUMENT_VERSION,
    }
}

/** Why the account would refuse a document, or null if it would take it. */
const documentProblem = (document: UserMontageDocument): string | null => {
    const fits = (value: unknown, depth: number): boolean => {
        if (depth > MAX_DOCUMENT_DEPTH) {
            return false
        }
        if (typeof value === 'string') {
            return value.length <= MAX_STRING_LENGTH
        }
        if (Array.isArray(value)) {
            return value.length <= MAX_DOCUMENT_ITEMS && value.every(item => fits(item, depth + 1))
        }
        if (isRecord(value)) {
            const entries = Object.entries(value)
            return entries.length <= MAX_DOCUMENT_ITEMS
                   && entries.every(([key, item]) => key.length <= MAX_KEY_LENGTH && fits(item, depth + 1))
        }
        return true
    }
    if (JSON.stringify(document).length > MAX_DOCUMENT_BYTES) {
        return 'There is no room for more montages; delete some to make room.'
    }
    if (!fits(document, 0)) {
        return 'The montage is too large to be saved; shorten its names or remove derivations.'
    }
    return null
}

const notify = () => {
    for (const listener of listeners) {
        try {
            listener()
        } catch (error) {
            Log.warn(`A listener of the user montages failed: ${error}.`, SCOPE)
        }
    }
}

const readBrowserCopy = (): UserMontageDocument => {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY)
        const parsed = parseDocument(stored ? JSON.parse(stored) : null)
        if (!parsed) {
            Log.warn(`The montages stored in this browser are of a newer format and were not read.`, SCOPE)
            browserAvailable = false
            return emptyDocument()
        }
        return parsed
    } catch (error) {
        Log.warn(`The montages stored in this browser could not be read: ${error}.`, SCOPE)
        browserAvailable = false
        return emptyDocument()
    }
}

const writeBrowserCopy = () => {
    if (!browserAvailable) {
        return
    }
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
    } catch (error) {
        Log.warn(`The montages could not be stored in this browser: ${error}.`, SCOPE)
        browserAvailable = false
    }
}

/** Address of the configured montage backend, or an empty string when montages stay in this browser. */
export const getUserMontagesBackend = (): string => {
    return SETTINGS.app.userMontagesBackend || ''
}

/** Read the account copy, returning it with its revision, or null when it cannot be read. */
const readAccountCopy = async (backend: string) => {
    try {
        const response = await fetch(backend, { credentials: 'same-origin', signal: timeoutSignal() })
        if (!response.ok) {
            Log.warn(`Reading the user montages backend failed with ${response.status}.`, SCOPE)
            return null
        }
        const body = await response.json() as { revision?: unknown, settings?: unknown }
        if (typeof body?.revision !== 'string') {
            Log.warn(`The user montages backend returned an unexpected response shape.`, SCOPE)
            return null
        }
        const document = parseDocument(body.settings)
        if (!document) {
            Log.warn(`The montages stored in the account are of a newer format; they are not changed here.`, SCOPE)
            accountForeign = true
            return null
        }
        return { document, revision: body.revision }
    } catch (error) {
        Log.warn(`Could not reach the user montages backend to read montages: ${error}.`, SCOPE)
        return null
    }
}

/** Write the current document to the account, merging and retrying when the account has moved on. */
const writeAccountCopy = async () => {
    saveTimer = null
    const backend = getUserMontagesBackend()
    if (!backend || accountRevision === null || accountForeign) {
        return
    }
    for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt++) {
        try {
            const response = await fetch(backend, {
                body: JSON.stringify({ revision: accountRevision, settings: current }),
                credentials: 'same-origin',
                headers: jsonWriteHeaders(),
                method: 'PUT',
                signal: timeoutSignal(),
            })
            if (response.status === 409) {
                const account = await readAccountCopy(backend)
                if (!account) {
                    return
                }
                accountRevision = account.revision
                current = mergeUserMontageDocuments(current, account.document)
                writeBrowserCopy()
                notify()
                continue
            }
            if (!response.ok) {
                Log.warn(`Saving montages to the user montages backend failed with ${response.status}.`, SCOPE)
                return
            }
            const body = await response.json() as { revision?: unknown }
            accountRevision = typeof body?.revision === 'string' ? body.revision : accountRevision
            return
        } catch (error) {
            Log.warn(`Could not reach the user montages backend to save montages: ${error}.`, SCOPE)
            return
        }
    }
    Log.warn(
        `The montages changed elsewhere too often to be saved to the account; they are kept in this browser.`,
        SCOPE,
    )
}

const scheduleAccountWrite = () => {
    if (!getUserMontagesBackend() || accountRevision === null) {
        return
    }
    if (saveTimer !== null) {
        clearTimeout(saveTimer)
    }
    saveTimer = setTimeout(writeAccountCopy, SAVE_DEBOUNCE_MS)
}

/** Replace the current document, store it and tell the listeners; refused if it would not fit the account. */
const commit = (next: UserMontageDocument): string | null => {
    const problem = documentProblem(next)
    if (problem) {
        return problem
    }
    current = next
    writeBrowserCopy()
    scheduleAccountWrite()
    notify()
    return null
}

/** A time later than any the montage has carried, so the change wins a merge even against a skewed clock. */
const nextModifiedAt = (previous?: UserMontage) => Math.max(Date.now(), (previous?.modifiedAt ?? 0) + 1)

const newId = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID().replace(/-/g, '')
    }
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
}

/**
 * Remove a montage, leaving a tombstone that keeps it from coming back from another copy.
 * @param id - The montage's id.
 * @returns True if there was such a montage.
 */
export const deleteUserMontage = (id: string): boolean => {
    if (!current.montages.some(m => m.id === id)) {
        return false
    }
    commit({
        deleted: [...current.deleted.filter(d => d.id !== id), { at: Date.now(), id }],
        montages: current.montages.filter(m => m.id !== id),
        version: USER_MONTAGE_DOCUMENT_VERSION,
    })
    return true
}

/** The user's montages pinned to the top of the montage menu, in the order they were pinned. */
export const getPinnedUserMontages = (): UserMontage[] => {
    return current.montages.filter(m => m.pinnedAt !== null).sort((a, b) => a.pinnedAt! - b.pinnedAt!)
}

/** The user's montages, in the order they were made. */
export const getUserMontages = (): UserMontage[] => {
    return [...current.montages]
}

/** Where the user's montages are kept: in this browser beyond the session, and in the user's account. */
export const getUserMontageStorage = (): UserMontageStorage => {
    return {
        account: !!getUserMontagesBackend() && accountRevision !== null && !accountForeign,
        browser: browserAvailable,
    }
}

/**
 * Load the user's montages: the browser copy, merged with the account copy where there is one. Every call waits for
 * the same load, which happens once a session.
 * @returns The montages.
 */
export const loadUserMontages = (): Promise<UserMontage[]> => {
    if (loading) {
        return loading
    }
    loading = (async () => {
        current = readBrowserCopy()
        if (browserAvailable && typeof window !== 'undefined') {
            // Another tab saving a montage writes the same storage, which this tab hears of here.
            window.addEventListener('storage', event => {
                if (event.key !== STORAGE_KEY || !event.newValue) {
                    return
                }
                try {
                    const other = parseDocument(JSON.parse(event.newValue))
                    if (other) {
                        current = mergeUserMontageDocuments(current, other)
                        notify()
                    }
                } catch (error) {
                    Log.warn(`Montages stored by another tab could not be read: ${error}.`, SCOPE)
                }
            })
        }
        const backend = getUserMontagesBackend()
        const account = backend ? await readAccountCopy(backend) : null
        if (account) {
            accountRevision = account.revision
            const merged = mergeUserMontageDocuments(current, account.document)
            const changed = JSON.stringify(merged) !== JSON.stringify(account.document)
            current = merged
            if (changed) {
                scheduleAccountWrite()
            }
        }
        writeBrowserCopy()
        notify()
        return getUserMontages()
    })()
    return loading
}

/**
 * Listen to changes of the user's montages, from this tab or merged in from another copy.
 * @param listener - Called after every change.
 * @returns A function that removes the listener.
 */
export const onUserMontagesChange = (listener: () => void) => {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

/**
 * Save a new or changed montage. A new montage gets an id, and its template is named after it.
 * @param montage - The montage; without an id it is saved as a new one.
 * @returns The saved montage, or the reason it could not be saved.
 */
export const saveUserMontage = (montage: {
    id?: string
    setup: string
    template: BiosignalMontageGroupedTemplate
}): { error: string } | { montage: UserMontage } => {
    const previous = montage.id ? current.montages.find(m => m.id === montage.id) : undefined
    const id = previous?.id || newId()
    const saved = {
        id,
        modifiedAt: nextModifiedAt(previous),
        pinnedAt: previous?.pinnedAt ?? null,
        setup: montage.setup,
        template: { ...montage.template, name: `${USER_MONTAGE_PREFIX}${id}` },
    }
    const montages = previous
                   ? current.montages.map(m => m.id === id ? saved : m)
                   : [...current.montages, saved]
    const error = commit({ ...current, montages })
    return error ? { error } : { montage: saved }
}

/**
 * Pin a montage to the top of the montage menu, after the montages pinned before it, or unpin it.
 * @param id - The montage's id.
 * @param pinned - Pin (true) or unpin (false).
 * @returns True if the montage was changed.
 */
export const setUserMontagePinned = (id: string, pinned: boolean): boolean => {
    const previous = current.montages.find(m => m.id === id)
    if (!previous || (previous.pinnedAt !== null) === pinned) {
        return false
    }
    const changed = { ...previous, modifiedAt: nextModifiedAt(previous), pinnedAt: pinned ? Date.now() : null }
    return commit({ ...current, montages: current.montages.map(m => m.id === id ? changed : m) }) === null
}

/** The id of a user montage's name on a recording, or null for a montage that is not a user montage. */
export const userMontageId = (name: string): string | null => {
    return name.startsWith(USER_MONTAGE_PREFIX) ? name.slice(USER_MONTAGE_PREFIX.length) : null
}
