/**
 * Tests for undoing and redoing annotation changes: labels go back through the label methods, and a change is undone in
 * the annotation set it was made in, whichever set is active by then.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest'
import type { AnnotationLabel, BiosignalAnnotationEvent, BiosignalResource } from '@epicurrents/core/types'

vi.mock('vuex', () => ({ useStore: () => ({ commit: vi.fn(), state: { APP: {} } }) }))

import { useBiosignalAnnotations } from '#app/views/biosignal/useBiosignalAnnotations'

type Item = { id: string }

/** A resource of two annotation sets, each holding items by id. */
const resource = () => {
    const stub = {
        activeAnnotationSet: 'default',
        sets: { default: { events: [], labels: [] }, own: { events: [], labels: [] } } as
            Record<string, Record<'events' | 'labels', Item[]>>,
        setActiveAnnotationSet: (id: string) => {
            if (!stub.sets[id]) {
                return false
            }
            stub.activeAnnotationSet = id
            return true
        },
        ids: (set: string, kind: 'events' | 'labels') => stub.sets[set][kind].map(item => item.id),
    }
    const add = (kind: 'events' | 'labels') => (_context: unknown, ...items: Item[]) => {
        stub.sets[stub.activeAnnotationSet][kind].push(...items)
    }
    const remove = (kind: 'events' | 'labels') => (_context: unknown, ...items: Item[]) => {
        const set = stub.sets[stub.activeAnnotationSet]
        const removed = set[kind].filter(item => items.some(({ id }) => id === item.id))
        set[kind] = set[kind].filter(item => !removed.includes(item))
        return removed
    }
    return Object.assign(stub, {
        addEvents: add('events'),
        addLabels: add('labels'),
        removeEvents: remove('events'),
        removeLabels: remove('labels'),
    })
}
const event = { id: 'e' } as BiosignalAnnotationEvent
const label = { id: 'l' } as AnnotationLabel

describe('undoing and redoing', () => {
    it('puts a removed event back into the set it was removed from', () => {
        const res = resource()
        const annotations = useBiosignalAnnotations(res as unknown as BiosignalResource)
        res.setActiveAnnotationSet('own')
        annotations.addUserEvents(event)
        annotations.removeUserEvents(event)
        res.setActiveAnnotationSet('default')
        annotations.undoAction()
        expect(res.ids('own', 'events')).toEqual(['e'])
        expect(res.ids('default', 'events')).toEqual([])
        expect(res.activeAnnotationSet).toBe('own')
        res.setActiveAnnotationSet('default')
        annotations.redoAction()
        expect(res.ids('own', 'events')).toEqual([])
    })

    it('drops a change made in a set that is gone, leaving the active set as it is', () => {
        const res = resource()
        const annotations = useBiosignalAnnotations(res as unknown as BiosignalResource)
        res.setActiveAnnotationSet('own')
        annotations.addUserEvents(event)
        annotations.removeUserEvents(event)
        res.setActiveAnnotationSet('default')
        delete res.sets.own
        annotations.undoAction()
        expect(res.ids('default', 'events')).toEqual([])
        expect(annotations.redoableActions.value).toEqual([])
    })

    it('puts a removed label back as a label, and removes it again', () => {
        const res = resource()
        const annotations = useBiosignalAnnotations(res as unknown as BiosignalResource)
        annotations.addUserLabels(label)
        annotations.removeUserLabels(label)
        annotations.undoAction()
        expect(res.ids('default', 'labels')).toEqual(['l'])
        expect(res.ids('default', 'events')).toEqual([])
        annotations.redoAction()
        expect(res.ids('default', 'labels')).toEqual([])
    })

    it('removes an added label and adds it again', () => {
        const res = resource()
        const annotations = useBiosignalAnnotations(res as unknown as BiosignalResource)
        annotations.addUserLabels(label)
        annotations.addUndoAction('add-labels', true, label)
        annotations.undoAction()
        expect(res.ids('default', 'labels')).toEqual([])
        annotations.redoAction()
        expect(res.ids('default', 'labels')).toEqual(['l'])
    })
})
