/**
 * Unit tests for choosing the selections an analysis window compares.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { chooseCompareSelections, openedCompareIndex } from '#app/views/biosignal/compareSelections'

const sel = (name: string | null) => ({ channel: name ? { name } : null, name })

describe('chooseCompareSelections', () => {
    it('takes the first three channel selections in order', () => {
        const all = ['a', 'b', 'c', 'd', 'e'].map(sel)
        expect(chooseCompareSelections(all, 0).map(s => s.name)).toEqual(['a', 'b', 'c'])
    })

    it('puts a later opened selection in the last place', () => {
        const all = ['a', 'b', 'c', 'd', 'e'].map(sel)
        const chosen = chooseCompareSelections(all, 4)
        expect(chosen.map(s => s.name)).toEqual(['a', 'b', 'e'])
        expect(openedCompareIndex(all, 4, chosen)).toBe(2)
    })

    it('indexes the opened selection among all selections, global ones included', () => {
        const all = [sel(null), sel('a'), sel('b'), sel('c'), sel('d')]
        const chosen = chooseCompareSelections(all, 4)
        expect(chosen.map(s => s.name)).toEqual(['a', 'b', 'd'])
        expect(openedCompareIndex(all, 4, chosen)).toBe(2)
        expect(openedCompareIndex(all, 2, chosen)).toBe(1)
    })

    it('opens on the first compared selection for a global one', () => {
        const all = [sel('a'), sel(null)]
        const chosen = chooseCompareSelections(all, 1)
        expect(chosen.map(s => s.name)).toEqual(['a'])
        expect(openedCompareIndex(all, 1, chosen)).toBe(0)
    })

    it('compares nothing when no selection has a channel', () => {
        expect(chooseCompareSelections([sel(null)], 0)).toEqual([])
    })
})
