/**
 * Unit tests for the spectrogram's per-epoch levels: weighted by frequency, or relative to the fitted background.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { describe, expect, it } from 'vitest'
import { columnLevels } from '../src/app/modules/eeg/trends/spectrogram/columnLevels'

const BINS = 30

/** One epoch of a 1/f² background, with `bump` times the background's power in bin `rhythm` when given. */
const epoch = (rhythm?: number, bump = 1) => Array.from({ length: BINS }, (_v, k) => {
    const background = 1/(k + 0.5)**2
    return k === rhythm ? bump*background : background
})

const argmax = (values: number[]) => values.indexOf(Math.max(...values))

describe('columnLevels', () => {
    it('weights each bin by its frequency', () => {
        const levels = columnLevels([0, 2, 4, 6], 1, 3, false)
        expect(levels).toEqual([2, 8, 18])
    })

    it('leaves a steep background largest in the lowest bins when weighted by frequency', () => {
        expect(argmax(columnLevels(epoch(20, 4), 0, BINS, false))).toBe(0)
    })

    it('finds a fast rhythm against the background', () => {
        const levels = columnLevels(epoch(20, 4), 0, BINS, true)
        expect(argmax(levels)).toBe(20)
        expect(levels[20]).toBeCloseTo(4, 0)
        expect(levels[5]).toBeCloseTo(1, 1)
    })

    it('reads a broad rhythm against the background beneath it', () => {
        const power = epoch().map((p, k) => k >= 8 && k <= 12 ? 6*p : p)
        const levels = columnLevels(power, 0, BINS, true)
        expect(levels[10]).toBeCloseTo(6, 0)
        expect(levels[20]).toBeCloseTo(1, 1)
    })

    it('reads a second epoch from its own offset', () => {
        const levels = columnLevels([...epoch(), ...epoch(12, 5)], BINS, BINS, true)
        expect(argmax(levels)).toBe(12)
    })

    it('gives a gap epoch no levels', () => {
        const gap = new Array<number>(BINS).fill(Number.NaN)
        expect(columnLevels(gap, 0, BINS, true).every(v => v === 0)).toBe(true)
        expect(columnLevels(gap, 0, BINS, false).every(v => v === 0)).toBe(true)
    })
})
