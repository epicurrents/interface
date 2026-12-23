/**
 * Announcing the annotation events under a recording's main cursor, and the EEG viewer's choice of which events count:
 * the codes its settings name, a HED term with every term below it.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EventScopes } from '@epicurrents/core'
import type { BiosignalAnnotationEvent, BiosignalMontage } from '@epicurrents/core/types'
import type { HedScoreTermIndex } from '@epicurrents/eeg-module/types'
import { CursorEventAnnouncer, eventsAtTime } from '#app/views/biosignal/cursorEvents'
import { cursorEventMatcher, hedTags, needsHedIndex } from '#app/modules/eeg/cursorEvents'
import { settings } from '#app/modules/eeg/config'
import { InterfaceEvents } from '#events/EventTypes'

/** An event of `duration` seconds from `start`, on `channels`, coded under `hed` with `code`. */
const event = (id: string, start: number, duration: number, channels: (number | string)[], code?: string) => ({
    channels, codes: code === undefined ? {} : { hed: code }, duration, id, start,
}) as unknown as BiosignalAnnotationEvent

/** A recording of three contacts, with seizure events spreading from LA1 to LA2 and an artefact on LB1. */
const recording = () => ({
    visibleEvents: [
        event('onset', 10, 20, ['LA1'], 'Focal-onset-epileptic-seizure'),
        event('spread', 15, 10, [1], '(Electroencephalographic-seizure, Finding-amplitude/100 uV)'),
        event('artefact', 12, 5, ['LB1'], 'Eye-blink-artifact'),
        event('marker', 15, 0, ['LB1'], 'Epileptic-seizure'),
    ],
    id: 'EEG 1',
    recordMontage: {
        channels: [
            { active: 0, name: 'LA1', reference: [] },
            { active: 1, name: 'LA2', reference: [] },
            { active: 2, name: 'LB1', reference: [] },
        ],
    } as unknown as BiosignalMontage,
})

/** The part of HED-SCORE the events use: the seizure terms under Episode, and an artefact term elsewhere. */
const index = (() => {
    const parents: Record<string, string | null> = {
        'Episode': null,
        'Epileptic-seizure': 'Episode',
        'Focal-onset-epileptic-seizure': 'Epileptic-seizure',
        'Electroencephalographic-seizure': 'Episode',
        'Seizure-PNES': 'Episode',
        'Artifact': null,
        'Eye-blink-artifact': 'Artifact',
    }
    return {
        getTerm: (name: string) => (name in parents ? { name, parent: parents[name] } : null),
    } as unknown as HedScoreTermIndex
})()

const SEIZURES = { hed: ['Epileptic-seizure', 'Electroencephalographic-seizure'] }

describe('the events under the cursor', () => {
    it('are those whose span holds the time, from their start up to their end', () => {
        const { visibleEvents: events } = recording()
        expect(eventsAtTime(events, 10).map(e => e.id)).toEqual(['onset'])
        expect(eventsAtTime(events, 15).map(e => e.id)).toEqual(['onset', 'spread', 'artefact'])
        expect(eventsAtTime(events, 25).map(e => e.id)).toEqual(['onset'])
        expect(eventsAtTime(events, 30)).toEqual([])
    })

    it('leave out an instant event, which spans no time', () => {
        expect(eventsAtTime(recording().visibleEvents, 15).map(e => e.id)).not.toContain('marker')
    })
})

describe('the EEG matcher', () => {
    it('counts a listed HED term and every term below it, by any tag of a code', () => {
        const matches = cursorEventMatcher(SEIZURES, index)!
        const { visibleEvents: events } = recording()
        expect(events.filter(matches).map(e => e.id)).toEqual(['onset', 'spread', 'marker'])
    })

    it('counts only the listed terms themselves before the index is loaded', () => {
        const matches = cursorEventMatcher(SEIZURES, null)!
        expect(recording().visibleEvents.filter(matches).map(e => e.id)).toEqual(['spread', 'marker'])
    })

    it('counts a code of another standard by its value', () => {
        const matches = cursorEventMatcher({ 'epicurrents.eeg': ['photic'] }, null)!
        const coded = { ...event('p', 0, 5, []), codes: { 'epicurrents.eeg': 'photic' } } as BiosignalAnnotationEvent
        expect(matches(coded)).toBe(true)
        expect(matches(event('q', 0, 5, [], 'Epileptic-seizure'))).toBe(false)
    })

    it('is none when the settings name no code', () => {
        expect(cursorEventMatcher({}, index)).toBeNull()
        expect(cursorEventMatcher({ hed: [] }, index)).toBeNull()
        expect(cursorEventMatcher(undefined, index)).toBeNull()
    })

    it('reads the tags of a code without their values and groups', () => {
        expect(hedTags('(Focal-onset-epileptic-seizure, Finding-amplitude/100 uV), Eye-blink-artifact')).toEqual([
            'Focal-onset-epileptic-seizure', 'Finding-amplitude', 'Eye-blink-artifact',
        ])
    })

    it('needs the index for a HED code only', () => {
        expect(needsHedIndex(SEIZURES)).toBe(true)
        expect(needsHedIndex({ 'epicurrents.eeg': ['photic'] })).toBe(false)
    })

    it('counts seizures by default', () => {
        expect(settings.cursorEvents.codes).toEqual(SEIZURES)
    })
})

describe('announcing the events under the cursor', () => {
    const dispatched = [] as [string, string, string, Record<string, unknown>][]
    let previous: unknown

    beforeEach(() => {
        dispatched.length = 0
        previous = window.__EPICURRENTS__
        const bus = {
            dispatchScopedEvent: (name: string, scope: string, phase: string, detail: Record<string, unknown>) => {
                dispatched.push([name, scope, phase, detail])
            },
        }
        ;(window as unknown as Record<string, unknown>).__EPICURRENTS__ = { ...(previous ?? {}), EVENT_BUS: bus }
    })

    afterEach(() => {
        (window as unknown as Record<string, unknown>).__EPICURRENTS__ = previous
    })

    const details = () => dispatched.map(([, , , detail]) => detail)

    it('names the matching events and the electrodes they involve as the cursor moves through them', () => {
        const announcer = new CursorEventAnnouncer()
        const resource = recording()
        const matches = cursorEventMatcher(SEIZURES, index)
        for (const time of [5, 11, 12, 16, 20, 26, 31]) {
            announcer.announce(resource, time, matches)
        }
        expect(dispatched[0].slice(0, 3)).toEqual([InterfaceEvents.CURSOR_EVENTS_CHANGED, EventScopes.INTERFACE, 'after'])
        expect(details()).toEqual([
            { electrodes: ['LA1'], eventIds: ['onset'], resourceId: 'EEG 1', time: 11 },
            { electrodes: ['LA1', 'LA2'], eventIds: ['onset', 'spread'], resourceId: 'EEG 1', time: 16 },
            { electrodes: ['LA1'], eventIds: ['onset'], resourceId: 'EEG 1', time: 26 },
            { electrodes: [], eventIds: [], resourceId: 'EEG 1', time: 31 },
        ])
    })

    it('announces nothing while no event counts', () => {
        const announcer = new CursorEventAnnouncer()
        announcer.announce(recording(), 15, null)
        announcer.announce(recording(), 15, cursorEventMatcher({ hed: ['Seizure-PNES'] }, index))
        expect(dispatched).toEqual([])
    })

    it('announces again at the same place when the matcher or the events change', () => {
        const announcer = new CursorEventAnnouncer()
        const resource = recording()
        announcer.announce(resource, 16, cursorEventMatcher(SEIZURES, null))
        announcer.refresh(cursorEventMatcher(SEIZURES, index))
        resource.visibleEvents = resource.visibleEvents.filter(e => e.id !== 'spread')
        announcer.refresh()
        expect(details().map(d => d.eventIds)).toEqual([['spread'], ['onset', 'spread'], ['onset']])
    })

    it('says the cursor is gone when cleared, once there were events to leave', () => {
        const announcer = new CursorEventAnnouncer()
        announcer.clear()
        announcer.announce(recording(), 11, cursorEventMatcher(SEIZURES, index))
        announcer.clear()
        announcer.refresh()
        expect(details()).toEqual([
            { electrodes: ['LA1'], eventIds: ['onset'], resourceId: 'EEG 1', time: 11 },
            { electrodes: [], eventIds: [], resourceId: 'EEG 1', time: null },
        ])
    })

    it('clears the last recording\'s events before announcing another\'s', () => {
        const announcer = new CursorEventAnnouncer()
        const matches = cursorEventMatcher(SEIZURES, index)
        announcer.announce(recording(), 11, matches)
        announcer.announce({ ...recording(), id: 'EEG 2' }, 11, matches)
        expect(details().map(d => [d.resourceId, d.eventIds])).toEqual([
            ['EEG 1', ['onset']], ['EEG 1', []], ['EEG 2', ['onset']],
        ])
    })
})
