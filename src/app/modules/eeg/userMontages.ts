/**
 * The EEG module's side of the montages a user has defined: making them available on a recording, the montages a
 * recording keeps for its session only, the previous montage the rotate control returns to, and the pinned montages
 * the number hotkeys select.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { BiosignalMontage, BiosignalMontageGroupedTemplate, ConfigChannelLayout } from '@epicurrents/core/types'
import type { EegResource, EegUserMontage } from '@epicurrents/eeg-module/types'
import { Log } from 'scoped-event-log'
import {
    getPinnedUserMontages,
    getUserMontages,
    loadUserMontages,
    onUserMontagesChange,
    USER_MONTAGE_PREFIX,
} from '#store/userMontages'

const SCOPE = 'eeg-user-montages'

/** Name of the montage a montage being edited is previewed in. */
export const DRAFT_MONTAGE = `${USER_MONTAGE_PREFIX}draft`
/** Prefix of the name of a montage kept for the session of one recording only. */
export const SESSION_MONTAGE_PREFIX = `${USER_MONTAGE_PREFIX}session-`
/** How many pinned montages the number hotkeys reach. */
export const PINNED_MONTAGE_SLOTS = 9

/** What the interface keeps about one recording's montages. */
type RecordingState = {
    /** Name of the montage that was active before the current one, null for the raw signals, undefined for none. */
    previous: string | null | undefined
    /** The montage shown before the draft, which counts as the previous one once the draft gives way to another. */
    beforeDraft: string | null | undefined
    /** Have the raw signals been shown; until they have, a recording opening on a montage has nothing before it. */
    rawShown: boolean
    /** Montages kept for this recording's session only, in the order they were kept. */
    session: EegUserMontage[]
}

const recordings = new WeakMap<EegResource, RecordingState>()
let sessionCount = 0

const stateOf = (resource: EegResource) => {
    let state = recordings.get(resource)
    if (!state) {
        state = { beforeDraft: undefined, previous: undefined, rawShown: false, session: [] }
        recordings.set(resource, state)
    }
    return state
}

/**
 * Keep a montage on a recording for its session, without storing it. It is listed with the user's montages and gone
 * once the page is left.
 * @param resource - The recording.
 * @param setup - Name of the setup the montage is for.
 * @param template - The montage's grouped template.
 * @returns The name the montage has on the recording.
 */
export const addSessionMontage = (
    resource: EegResource,
    setup: string,
    template: BiosignalMontageGroupedTemplate,
) => {
    sessionCount++
    const name = `${SESSION_MONTAGE_PREFIX}${sessionCount}`
    stateOf(resource).session.push({ setup, template: { ...template, name } })
    return name
}

/**
 * The montage the rotate control switches to on a recording: the one active before the current one, as long as the
 * recording still has it.
 * @param resource - The recording.
 * @returns The name of the montage, null for the raw signals, or undefined when there is nothing to go back to.
 */
export const getPreviousMontage = (resource: EegResource): string | null | undefined => {
    const previous = recordings.get(resource)?.previous
    if (previous === null) {
        return null
    }
    if (previous === undefined || !resource.montages.some(m => m.name === previous)) {
        return undefined
    }
    return previous
}

/** Is the montage one of the user's: a saved montage, a session montage or the draft. */
export const isUserMontage = (montage: BiosignalMontage | string) => {
    return (typeof montage === 'string' ? montage : montage.name).startsWith(USER_MONTAGE_PREFIX)
}

/** Is the montage kept for the session only. */
export const isSessionMontage = (montage: BiosignalMontage | string) => {
    return (typeof montage === 'string' ? montage : montage.name).startsWith(SESSION_MONTAGE_PREFIX)
}

/**
 * What the montage editor opens on when asked to edit the user's montages: the montage shown, when it is one of the
 * user's saved montages, and the list of them otherwise.
 * @param resource - The recording, if one is open.
 */
export const montageEditorTarget = (resource?: EegResource | null) => {
    const active = resource?.activeMontage
    return active && isUserMontage(active) && !isSessionMontage(active) && active.name !== DRAFT_MONTAGE
        ? active.name
        : 'list'
}

/**
 * The montages the number hotkeys select on a recording: the user's pinned montages the recording has, in the order
 * they were pinned.
 * @param resource - The recording.
 */
export const pinnedMontageSlots = (resource: EegResource): BiosignalMontage[] => {
    const slots = [] as BiosignalMontage[]
    for (const pinned of getPinnedUserMontages()) {
        const montage = resource.montages.find(m => m.name === pinned.template.name)
        if (montage) {
            slots.push(montage)
        }
        if (slots.length === PINNED_MONTAGE_SLOTS) {
            break
        }
    }
    return slots
}

/**
 * Remove a session montage from a recording.
 * @param resource - The recording.
 * @param name - The montage's name.
 * @param layout - Gives the layout montages are set up with.
 */
export const removeSessionMontage = async (resource: EegResource, name: string, layout: () => ConfigChannelLayout) => {
    const state = stateOf(resource)
    state.session = state.session.filter(m => m.template.name !== name)
    await syncUserMontages(resource, layout)
}

/**
 * Make the user's montages and the recording's session montages available on a recording, and lay out the ones it
 * gains. A recording sets its own montages up first, so this is called once it has.
 * @param resource - The recording.
 * @param layout - Gives the layout montages are set up with.
 */
export const syncUserMontages = async (resource: EegResource, layout: () => ConfigChannelLayout) => {
    await loadUserMontages()
    const before = new Set(resource.montages)
    const montages = [
        ...getUserMontages().map(m => ({ setup: m.setup, template: m.template })),
        ...stateOf(resource).session,
    ]
    const problems = await resource.setUserMontages(montages)
    for (const [name, found] of Object.entries(problems)) {
        if (found.length) {
            Log.warn([`Montage '${name}' has problems:`, ...found], SCOPE)
        }
    }
    for (const montage of resource.montages) {
        if (!before.has(montage) && isUserMontage(montage)) {
            montage.setChannelLayout(layout())
        }
    }
}

/**
 * Follow a recording's active montage to remember the previous one, and keep the recording's user montages in step
 * with the stored ones. The draft is never remembered: the montage before it is, once the draft gives way to another
 * montage, as when one is saved, and nothing changes when it gives way to that same montage again.
 * @param resource - The recording.
 * @param subscriber - Subscriber the recording's listener is registered under.
 * @param layout - Gives the layout montages are set up with.
 * @returns A function that stops following the stored montages; the recording's listener is removed with the
 *          subscriber's.
 */
export const watchRecordingMontages = (
    resource: EegResource,
    subscriber: string,
    layout: () => ConfigChannelLayout,
) => {
    resource.onPropertyChange('activeMontage', (active, previous) => {
        const next = (active as BiosignalMontage | null)?.name ?? null
        const prior = (previous as BiosignalMontage | null | undefined)
        const priorName = prior === undefined ? undefined : prior?.name ?? null
        const state = stateOf(resource)
        if (next === null) {
            state.rawShown = true
        }
        if (priorName === undefined || next === priorName) {
            return
        }
        const counts = (name: string | null | undefined) => name !== undefined && (name !== null || state.rawShown)
        if (next === DRAFT_MONTAGE) {
            state.beforeDraft = priorName
            return
        }
        // Leaving the draft for a montage other than the one before it, such as one just saved, puts that one behind.
        const behind = priorName === DRAFT_MONTAGE ? state.beforeDraft : priorName
        if (counts(behind) && behind !== next) {
            state.previous = behind
        }
    }, subscriber)
    return onUserMontagesChange(() => {
        syncUserMontages(resource, layout).catch((error: unknown) => {
            Log.warn(`The user's montages could not be updated on ${resource.name}: ${error}.`, SCOPE)
        })
    })
}
