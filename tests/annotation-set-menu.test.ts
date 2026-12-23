/**
 * Tests for the Annotations submenu of the menubar: it follows the annotation sets of the active recording, including
 * sets added after the recording opened, and lets go of the recording followed before.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppMenubar from '#app/AppMenubar.vue'
import { chooseAnnotationSetVisible, resetAnnotationSetChoices } from '#app/views/biosignal/annotationSets'

const options = AppMenubar as unknown as {
    methods: { followAnnotationSets: (this: unknown) => void }
}

/** A recording with the sets `ids`, which keeps the handler given for them. */
const recording = (id: string, ...ids: string[]) => {
    const stub = {
        annotationSets: ids.map(set => ({ id: set, visible: true })),
        handlers: [] as (() => void)[],
        id,
        onPropertyChange: vi.fn((_property: string, handler: () => void) => {
            stub.handlers.push(handler)
        }),
        removeAllEventListeners: vi.fn(),
        setAnnotationSetVisible: vi.fn((set: string, visible: boolean) => {
            stub.annotationSets = stub.annotationSets.map(s => s.id === set ? { ...s, visible } : s)
            // Announced from within the call, as the resource does.
            stub.handlers.forEach(handler => handler())
            return true
        }),
        shown: () => stub.annotationSets.filter(s => s.visible).map(s => s.id),
    }
    return stub
}

const menubar = (active: unknown[]) => ({
    $store: { state: { APP: { activeDataset: { activeResources: active, id: 'D1' } } } },
    _dispatchReload: vi.fn(),
    followedResource: null as unknown,
})

beforeEach(() => {
    resetAnnotationSetChoices()
})

describe('following the annotation sets of the active recording', () => {
    it('reloads the menu when the sets of the recording change', () => {
        const first = recording('1')
        const bar = menubar([first])
        options.methods.followAnnotationSets.call(bar)
        expect(first.onPropertyChange.mock.calls[0][0]).toEqual(['annotationSets', 'events'])
        first.handlers[0]()
        expect(bar._dispatchReload).toHaveBeenCalledWith('annotation-sets-changed')
    })

    it('subscribes once, and moves with the active recording', () => {
        const first = recording('1')
        const second = recording('2')
        const bar = menubar([first])
        options.methods.followAnnotationSets.call(bar)
        options.methods.followAnnotationSets.call(bar)
        expect(first.onPropertyChange).toHaveBeenCalledTimes(1)
        bar.$store.state.APP.activeDataset.activeResources = [second]
        options.methods.followAnnotationSets.call(bar)
        expect(first.removeAllEventListeners).toHaveBeenCalledWith('AppMenubar')
        expect(second.onPropertyChange).toHaveBeenCalledTimes(1)
        bar.$store.state.APP.activeDataset.activeResources = []
        options.methods.followAnnotationSets.call(bar)
        expect(second.removeAllEventListeners).toHaveBeenCalledWith('AppMenubar')
        expect(bar.followedResource).toBeNull()
    })
})

describe('the choice of the sets to show', () => {
    it('carries to the next recording of the dataset, and to a set added after it opened', () => {
        chooseAnnotationSetVisible('D1', 'a', false)
        chooseAnnotationSetVisible('D1', 'b', false)
        chooseAnnotationSetVisible('D2', 'c', false)
        const next = recording('2', 'default', 'a', 'c')
        options.methods.followAnnotationSets.call(menubar([next]))
        expect(next.shown()).toEqual(['default', 'c'])
        next.annotationSets.push({ id: 'b', visible: true })
        next.handlers[0]()
        expect(next.shown()).toEqual(['default', 'c'])
    })

    it('leaves a set shown by other means as it is while the recording stays open', () => {
        chooseAnnotationSetVisible('D1', 'a', false)
        const open = recording('1', 'default', 'a')
        options.methods.followAnnotationSets.call(menubar([open]))
        open.setAnnotationSetVisible('a', true)
        expect(open.shown()).toEqual(['default', 'a'])
    })
})
