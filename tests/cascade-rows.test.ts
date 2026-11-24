/**
 * Tests for the pixel geometry of cascade rows: each row's band from its channel offset, and the row a vertical
 * position falls on.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { cascadeRowBands, rowAtY } from '../src/app/views/biosignal/cascadeRows'

/** Four rows on a 400 px plot, laid out with a half-row margin above the first and below the last. */
const OFFSETS = [
    { bottom: 0.7375, top: 0.9625 },
    { bottom: 0.5125, top: 0.7375 },
    { bottom: 0.2875, top: 0.5125 },
    { bottom: 0.0625, top: 0.2875 },
]

describe('cascadeRowBands', () => {
    it('places each band by its channel offset, counted from the top', () => {
        const bands = cascadeRowBands(OFFSETS, 400)
        expect(bands[0].top).toBeCloseTo(15)
        expect(bands[0].height).toBeCloseTo(90)
        expect(bands[3].top).toBeCloseTo(285)
    })

    it('gives a row without an offset an equal share of the height', () => {
        expect(cascadeRowBands([OFFSETS[0], null, undefined], 300)[1]).toEqual({ height: 100, top: 100 })
    })
})

describe('rowAtY', () => {
    const bands = cascadeRowBands(OFFSETS, 400)

    it('answers the row whose band holds the position', () => {
        expect(rowAtY(bands, 60)).toBe(0)
        expect(rowAtY(bands, 200)).toBe(2)
        expect(rowAtY(bands, 330)).toBe(3)
    })

    it('answers the nearest row for a position in a margin', () => {
        expect(rowAtY(bands, 2)).toBe(0)
        expect(rowAtY(bands, 398)).toBe(3)
    })

    it('answers the first row when there are none', () => {
        expect(rowAtY([], 100)).toBe(0)
    })
})
