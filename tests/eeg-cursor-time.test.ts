/**
 * The EEG viewer's reading of its main cursor: the cursor keeps its position in seconds from the start of the recording,
 * so what is placed at the cursor lands there however far the view has scrolled.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import EegViewer from '#app/modules/eeg/components/EegViewer.vue'

type Methods = Record<string, (...args: unknown[]) => unknown>
const { mainCursorTime } = (EegViewer as unknown as { methods: Methods }).methods

describe('the time at the main cursor', () => {
    it('is the cursor\'s own position, not offset by the start of the view', () => {
        const vm = { cursors: { mainCursorPos: 125 }, RESOURCE: { viewStart: 120 } }
        expect(mainCursorTime.call(vm)).toBe(125)
    })

    it('is the start of the recording for a cursor there', () => {
        expect(mainCursorTime.call({ cursors: { mainCursorPos: 0 }, RESOURCE: { viewStart: 0 } })).toBe(0)
    })

    it('is the start of the view without a cursor', () => {
        expect(mainCursorTime.call({ cursors: undefined, RESOURCE: { viewStart: 30 } })).toBe(30)
    })
})
