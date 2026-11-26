/**
 * The side pane beside a resource: which child it shows, in which theme, and the one radiology frame its pane and the
 * radiology view share.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { describe, expect, it } from 'vitest'
import { appContextClass, themeClass } from '#app/appContextClass'
import { claimFrame, holdsFrame, releaseFrame } from '#app/modules/rad/frameClaim'
import RadiologyPane from '#app/modules/rad/components/RadiologyPane.vue'
import RadiologyResource, {
    RADIOLOGY_CLEAR_MESSAGE,
    RADIOLOGY_HIGHLIGHT_MESSAGE,
    RADIOLOGY_RETURN_MESSAGE,
} from '#app/modules/rad/RadiologyResource'
import { sidePaneChild, sidePaneModalities, sidePaneTheme } from '#app/views/sidePane'
import type { DataResource } from '@epicurrents/core/types'

const child = (id: string, modality: string, state = 'ready') => ({ id, modality, state }) as unknown as DataResource
const parentOf = (...children: DataResource[]) => ({ childResources: children })
/** Only the radiology module provides a pane. */
const hasPane = (modality: string) => modality === 'rad'

describe('the child a side pane shows', () => {
    it('is the first child of the modality the pane is set to', () => {
        const parent = parentOf(child('doc', 'doc'), child('ct', 'rad'), child('mr', 'rad'))
        expect(sidePaneChild(parent, 'rad', hasPane)?.id).toBe('ct')
    })

    it('is none while the pane is closed', () => {
        expect(sidePaneChild(parentOf(child('ct', 'rad')), null, hasPane)).toBeNull()
    })

    it('is none for a modality whose module has no pane, though the resource has such a child', () => {
        expect(sidePaneChild(parentOf(child('doc', 'doc')), 'doc', hasPane)).toBeNull()
    })

    it('is none for a resource without a child of the modality, or no resource', () => {
        expect(sidePaneChild(parentOf(child('doc', 'doc')), 'rad', hasPane)).toBeNull()
        expect(sidePaneChild(null, 'rad', hasPane)).toBeNull()
    })

    it('is never a destroyed child', () => {
        const parent = parentOf(child('old', 'rad', 'destroyed'), child('ct', 'rad'))
        expect(sidePaneChild(parent, 'rad', hasPane)?.id).toBe('ct')
        expect(sidePaneChild(parentOf(child('old', 'rad', 'destroyed')), 'rad', hasPane)).toBeNull()
    })
})

describe('the panes offered beside a resource', () => {
    it('are the modalities of its children that have one, each once, in the order of the children', () => {
        const parent = parentOf(child('doc', 'doc'), child('ct', 'rad'), child('mr', 'rad'))
        expect(sidePaneModalities(parent, hasPane)).toEqual(['rad'])
        expect(sidePaneModalities(parent, () => true)).toEqual(['doc', 'rad'])
    })

    it('leave out destroyed children, and are none without a resource', () => {
        expect(sidePaneModalities(parentOf(child('old', 'rad', 'destroyed')), hasPane)).toEqual([])
        expect(sidePaneModalities(undefined, hasPane)).toEqual([])
    })
})

describe('the theme of a side pane', () => {
    it('is that of the view its resource opens in by default', () => {
        expect(sidePaneTheme(undefined, 'dark', 'light')).toBe('dark')
        expect(sidePaneTheme('own', 'dark', 'light')).toBe('dark')
    })

    it('follows the view it is in when the module asks for it', () => {
        expect(sidePaneTheme('view', 'dark', 'light')).toBe('light')
        expect(sidePaneTheme('view', 'light', 'dark')).toBe('dark')
    })

    it('is the view theme when the view its resource opens in is not known', () => {
        expect(sidePaneTheme('own', null, 'light')).toBe('light')
    })

    it('is given by the classes the application root uses for a theme', () => {
        expect(themeClass('dark')).toEqual(['epicv-dark-theme', 'wa-dark'])
        expect(appContextClass({ defaultTheme: 'light', theme: 'dark' })).toEqual(['epicv-app', ...themeClass('dark')])
    })
})

describe('the radiology frame', () => {
    it('is held by the host that claimed it last, and by no other', () => {
        claimFrame('view')
        claimFrame('pane')
        expect(holdsFrame('pane')).toBe(true)
        expect(holdsFrame('view')).toBe(false)
    })

    it('is released by its holder only', () => {
        claimFrame('pane')
        releaseFrame('view')
        expect(holdsFrame('pane')).toBe(true)
        releaseFrame('pane')
        expect(holdsFrame('pane')).toBe(false)
        expect(holdsFrame('view')).toBe(false)
    })
})

describe('the radiology pane', () => {
    type Methods = Record<string, (...args: unknown[]) => unknown>
    const options = RadiologyPane as unknown as { methods: Methods }
    const url = `${window.location.origin}/viewer/a`

    /** The pane over a study listed under a recording, recording what it dispatches and posts into its frame. */
    const pane = (holdsFrame = true) => {
        const study = new RadiologyResource('US', url)
        const recording = { childResources: [study], id: 'EEG 1', modality: 'eeg' } as unknown as DataResource
        const dispatched = [] as [string, unknown][]
        const posted = [] as [unknown, string][]
        const frameWindow = { postMessage: (message: unknown, origin: string) => posted.push([message, origin]) }
        const vm = {
            $store: {
                dispatch: (type: string, payload: unknown) => {
                    dispatched.push([type, payload])
                },
                state: { APP: { activeDataset: { resources: [{ resource: recording }] } } },
            },
            frame: { frameWindow: () => frameWindow },
            highlight: { cursor: [], hovered: false },
            holdsFrame,
            resource: study,
            viewerUrl: url,
        } as Record<string, unknown>
        for (const [name, method] of Object.entries(options.methods)) {
            vm[name] = method.bind(vm)
        }
        return {
            dispatched,
            posted,
            recording,
            study,
            vm: vm as typeof vm & Record<string, (...args: unknown[]) => void>,
        }
    }

    it('closes when its page asks to go back from the page origin', () => {
        const { dispatched, vm } = pane()
        vm.handleMessage({ data: { type: RADIOLOGY_RETURN_MESSAGE }, origin: window.location.origin })
        expect(dispatched).toEqual([['set-side-pane', null]])
    })

    it('ignores any other message, and a request from another origin', () => {
        const { dispatched, vm } = pane()
        vm.handleMessage({ data: { type: 'other' }, origin: window.location.origin })
        vm.handleMessage({ data: null, origin: window.location.origin })
        vm.handleMessage({ data: { type: RADIOLOGY_RETURN_MESSAGE }, origin: 'https://elsewhere.example' })
        expect(dispatched).toEqual([])
    })

    it('opens its study in the radiology view as the child of its recording', () => {
        const { dispatched, recording, study, vm } = pane()
        vm.openInView()
        expect(dispatched).toEqual([['set-active-child-resource', { child: study, parent: recording }]])
    })

    /** An interface event as the bus delivers it. */
    const busEvent = (detail: unknown) => ({ detail }) as unknown as CustomEvent

    it('posts the contacts of an event of its recording into the frame, to the page origin', () => {
        const { posted, vm } = pane()
        vm.handleAnnotationHovered(busEvent({ electrodes: ['LA1', 'LA2'], eventId: 'e', resourceId: 'EEG 1' }))
        vm.handleAnnotationUnhovered(busEvent({ resourceId: 'EEG 1' }))
        expect(posted).toEqual([
            [{ contacts: ['LA1', 'LA2'], type: RADIOLOGY_HIGHLIGHT_MESSAGE }, window.location.origin],
            [{ type: RADIOLOGY_CLEAR_MESSAGE }, window.location.origin],
        ])
    })

    it('clears the highlight for an event of its recording on no electrode', () => {
        const { posted, vm } = pane()
        vm.handleAnnotationHovered(busEvent({ electrodes: [], eventId: 'e', resourceId: 'EEG 1' }))
        expect(posted).toEqual([[{ type: RADIOLOGY_CLEAR_MESSAGE }, window.location.origin]])
    })

    it('ignores the events of another recording', () => {
        const { posted, vm } = pane()
        vm.handleAnnotationHovered(busEvent({ electrodes: ['LA1'], eventId: 'e', resourceId: 'EEG 2' }))
        vm.handleAnnotationUnhovered(busEvent({ resourceId: 'EEG 2' }))
        vm.handleAnnotationHovered(busEvent(undefined))
        expect(posted).toEqual([])
    })

    it('posts the contacts of the events under its recording\'s cursor, and clears them when there are none', () => {
        const { posted, vm } = pane()
        vm.handleCursorEventsChanged(busEvent({ electrodes: ['LA1'], eventIds: ['s'], resourceId: 'EEG 1', time: 3 }))
        vm.handleCursorEventsChanged(busEvent({ electrodes: [], eventIds: [], resourceId: 'EEG 1', time: 9 }))
        expect(posted).toEqual([
            [{ contacts: ['LA1'], type: RADIOLOGY_HIGHLIGHT_MESSAGE }, window.location.origin],
            [{ type: RADIOLOGY_CLEAR_MESSAGE }, window.location.origin],
        ])
    })

    it('keeps a hovered label\'s contacts over the cursor\'s, and returns to the cursor\'s when the pointer leaves', () => {
        const { posted, vm } = pane()
        vm.handleCursorEventsChanged(busEvent({ electrodes: ['LA1'], eventIds: ['s'], resourceId: 'EEG 1', time: 3 }))
        vm.handleAnnotationHovered(busEvent({ electrodes: ['RB2'], eventId: 'e', resourceId: 'EEG 1' }))
        vm.handleCursorEventsChanged(busEvent({ electrodes: ['LA1', 'LA2'], eventIds: ['s', 't'], resourceId: 'EEG 1' }))
        vm.handleAnnotationUnhovered(busEvent({ resourceId: 'EEG 1' }))
        expect(posted.map(([message]) => message)).toEqual([
            { contacts: ['LA1'], type: RADIOLOGY_HIGHLIGHT_MESSAGE },
            { contacts: ['RB2'], type: RADIOLOGY_HIGHLIGHT_MESSAGE },
            { contacts: ['LA1', 'LA2'], type: RADIOLOGY_HIGHLIGHT_MESSAGE },
        ])
    })

    it('ignores the cursor of another recording', () => {
        const { posted, vm } = pane()
        vm.handleCursorEventsChanged(busEvent({ electrodes: ['LA1'], eventIds: ['s'], resourceId: 'EEG 2' }))
        vm.handleCursorEventsChanged(busEvent(undefined))
        expect(posted).toEqual([])
    })

    it('posts nothing while the radiology view holds the frame', () => {
        const { posted, vm } = pane(false)
        vm.handleAnnotationHovered(busEvent({ electrodes: ['LA1'], eventId: 'e', resourceId: 'EEG 1' }))
        expect(posted).toEqual([])
    })
})
