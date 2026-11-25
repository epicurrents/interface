/**
 * The annotation labels telling the rest of the application which event the pointer is over, so a view beside the
 * recording can mark the electrodes the event involves.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EventScopes } from '@epicurrents/core'
import type { BiosignalMontage } from '@epicurrents/core/types'
import AnnotationLabels from '#app/views/biosignal/overlays/AnnotationLabels.vue'
import { InterfaceEvents } from '#events/EventTypes'

type Methods = Record<string, (...args: unknown[]) => unknown>
const options = AnnotationLabels as unknown as { methods: Methods }

/** A recording of two contacts, LA1 and LA2, with one event on LA2 and one on no channel. */
const labels = () => {
    const recordMontage = {
        channels: [
            { active: 0, name: 'LA1', reference: [] },
            { active: 1, name: 'LA2', reference: [] },
        ],
    } as unknown as BiosignalMontage
    const contexts = new Map([
        ['on-contact', { event: { channels: ['la2'], id: 'on-contact' } }],
        ['general', { event: { channels: [], id: 'general' } }],
    ])
    const vm = { annotationContexts: contexts, RESOURCE: { id: 'EEG 1', recordMontage } } as Record<string, unknown>
    for (const [name, method] of Object.entries(options.methods)) {
        vm[name] = method.bind(vm)
    }
    return vm as typeof vm & Record<string, (...args: unknown[]) => void>
}

describe('announcing the hovered annotation', () => {
    const dispatched = [] as [string, string, string, unknown][]
    let previous: unknown

    beforeEach(() => {
        dispatched.length = 0
        previous = window.__EPICURRENTS__
        const bus = {
            dispatchScopedEvent: (event: string, scope: string, phase: string, detail: unknown) => {
                dispatched.push([event, scope, phase, detail])
            },
        }
        ;(window as unknown as Record<string, unknown>).__EPICURRENTS__ = { ...(previous ?? {}), EVENT_BUS: bus }
    })

    afterEach(() => {
        (window as unknown as Record<string, unknown>).__EPICURRENTS__ = previous
    })

    it('names the event entered and the electrodes it involves', () => {
        labels().announceHover('on-contact', null)
        expect(dispatched).toEqual([[
            InterfaceEvents.ANNOTATION_HOVERED,
            EventScopes.INTERFACE,
            'after',
            { electrodes: ['LA2'], eventId: 'on-contact', resourceId: 'EEG 1' },
        ]])
    })

    it('names no electrode for an event on no channel', () => {
        labels().announceHover('general', 'on-contact')
        expect(dispatched[0][3]).toEqual({ electrodes: [], eventId: 'general', resourceId: 'EEG 1' })
    })

    it('says the pointer has left, once there was an event to leave', () => {
        const vm = labels()
        vm.announceHover(null, 'on-contact')
        vm.announceHover(null, null)
        expect(dispatched).toEqual([[
            InterfaceEvents.ANNOTATION_UNHOVERED,
            EventScopes.INTERFACE,
            'after',
            { resourceId: 'EEG 1' },
        ]])
    })

    it('says the pointer has left when the hovered event is no longer shown', () => {
        labels().announceHover('scrolled-away', 'on-contact')
        expect(dispatched.map(([event]) => event)).toEqual([InterfaceEvents.ANNOTATION_UNHOVERED])
    })
})
