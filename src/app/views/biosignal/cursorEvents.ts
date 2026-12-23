/**
 * Announcing the annotation events under a recording's main cursor.
 *
 * A view beside the recording can follow the events the cursor is within as the reader moves it, the way it follows
 * the label under the pointer: an image whose segments are labelled by contact can light up the contacts a seizure
 * involves at that moment, and dragging the cursor forward shows the seizure spread. A view decides which events count
 * through a matcher, since that is a question about the events' codes, which only a module can answer.
 *
 * An event counts while the cursor is within its span, from its start up to but not including its end. An instant
 * event, one of no duration, covers no span and is never under the cursor.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { BiosignalAnnotationEvent, BiosignalResource } from '@epicurrents/core/types'
import { EventScopes } from '@epicurrents/core'
import { InterfaceEvents } from '#events/EventTypes'
import { eventElectrodeNames } from './eventChannels'

/** Whether an event is one a view announces while the cursor is within it. */
export type CursorEventMatcher = (event: BiosignalAnnotationEvent) => boolean

/**
 * The events of `events` whose span contains `time`, in their own order.
 * @param events - The events to search.
 * @param time - The cursor's position, in seconds from the start of the recording.
 */
export function eventsAtTime (events: readonly BiosignalAnnotationEvent[], time: number) {
    return events.filter(event => event.duration > 0 && event.start <= time && time < event.start + event.duration)
}

/**
 * Tells the rest of the application which matching events are under a recording's main cursor, once each time the set
 * changes. It keeps the last position and matcher it was given, so a view can announce again when either the matcher
 * or the recording's events change without the cursor having moved.
 */
export class CursorEventAnnouncer {
    /** The events last announced, as their sorted ids, so an unchanged set is not announced again. */
    protected _announced = ''
    protected _matcher: CursorEventMatcher | null = null
    protected _resource: Pick<BiosignalResource, 'id' | 'recordMontage' | 'visibleEvents'> | null = null
    protected _time: number | null = null

    /**
     * Announce the matching events at `time` on `resource`, if they are not those announced last.
     * @param resource - The recording the cursor is on.
     * @param time - The cursor's position in seconds from the start of the recording, or null when there is none.
     * @param matcher - Which events count, or null when none do.
     */
    announce (
        resource: Pick<BiosignalResource, 'id' | 'recordMontage' | 'visibleEvents'>,
        time: number | null,
        matcher: CursorEventMatcher | null,
    ) {
        if (this._resource && this._resource.id !== resource.id) {
            this.clear()
        }
        this._resource = resource
        this._time = time
        this._matcher = matcher
        const events = time === null || !matcher ? [] : eventsAtTime(resource.visibleEvents ?? [], time).filter(matcher)
        const key = events.map(event => event.id).sort().join('\n')
        if (key === this._announced) {
            return
        }
        this._announced = key
        const electrodes = [] as string[]
        for (const event of events) {
            for (const name of eventElectrodeNames(resource, event.channels)) {
                if (!electrodes.includes(name)) {
                    electrodes.push(name)
                }
            }
        }
        window.__EPICURRENTS__?.EVENT_BUS?.dispatchScopedEvent(
            InterfaceEvents.CURSOR_EVENTS_CHANGED,
            EventScopes.INTERFACE,
            'after',
            { electrodes, eventIds: events.map(event => event.id), resourceId: resource.id, time },
        )
    }

    /** Announce that no event is under the cursor, if any was, and forget the recording. */
    clear () {
        if (this._resource && this._announced) {
            this.announce(this._resource, null, null)
        }
        this._resource = null
        this._time = null
        this._matcher = null
        this._announced = ''
    }

    /**
     * Announce again at the last position, with `matcher` in place of the last one where it is given.
     * @param matcher - Which events count from now on; the last matcher is kept when it is undefined.
     */
    refresh (matcher?: CursorEventMatcher | null) {
        if (this._resource) {
            this.announce(this._resource, this._time, matcher === undefined ? this._matcher : matcher)
        }
    }
}
