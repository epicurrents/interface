/**
 * Selecting the active dataset: the store hands core the dataset itself, never the reactive proxy the store's state
 * wraps it in, so core recognises a re-selection of the active dataset by identity and leaves its open study alone.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { isProxy, reactive } from 'vue'
import { actions, ActionTypes } from '#store/actions'
import { mutations } from '#store/mutations'

/** A dataset as core holds it, and the store state's reactive view of the same list. */
const store = () => {
    const dataset = { id: 'set-1', name: 'Dataset 1' }
    const received = [] as unknown[]
    const raw = {
        APP: { datasets: [dataset] },
        setActiveDataset: (payload: unknown) => {
            received.push(payload)
        },
    }
    const state = reactive(raw)
    const commit = (type: string, payload: unknown) => {
        (mutations as unknown as Record<string, (s: unknown, p: unknown) => void>)[type](state, payload)
    }
    return { dataset, injectee: { commit, dispatch: () => undefined, state }, received, state }
}

const select = (injectee: ReturnType<typeof store>['injectee'], payload: unknown) => {
    (actions[ActionTypes.SET_ACTIVE_DATASET] as (i: unknown, p: unknown) => void)(injectee, payload)
}

describe('setting the active dataset', () => {
    it('hands core the dataset behind the proxy a selector reads from the state', () => {
        const { dataset, injectee, received, state } = store()
        const shown = state.APP.datasets[0]
        expect(isProxy(shown)).toBe(true)
        select(injectee, shown)
        expect(received).toHaveLength(1)
        expect(received[0]).toBe(dataset)
    })

    it('hands core the dataset itself when chosen by index', () => {
        const { dataset, injectee, received } = store()
        select(injectee, 0)
        expect(received[0]).toBe(dataset)
    })

    it('passes a null through', () => {
        const { injectee, received } = store()
        select(injectee, null)
        expect(received).toEqual([null])
    })
})
