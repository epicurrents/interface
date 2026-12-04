/**
 * Unit tests for reading a spectrum against its falling background.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { bandExcesses, detrend, dominantPeak, elevatedBand, fitBackground } from '#app/views/biosignal/spectrum'

const bins = Array.from({ length: 80 }, (_, i) => i*0.5)
/** A 1/f² background, with power added at the given bins. */
const spectrum = (extra: Record<number, number> = {}) => bins.map((f, i) => (f ? 1/(f*f) : 100) + (extra[i] ?? 0))

describe('fitBackground', () => {
    it('fits a power law to the window', () => {
        const background = fitBackground(bins, spectrum(), 0.5, 30)
        expect(background?.powerAt(2)).toBeCloseTo(0.25, 6)
        expect(background?.powerAt(10)).toBeCloseTo(0.01, 6)
    })

    it('has no fit for a window with fewer than three bins', () => {
        expect(fitBackground(bins, spectrum(), 10, 10.5)).toBeNull()
    })

    it('fits beneath a rhythm when rejecting peaks', () => {
        // A broad rhythm around 10 Hz on a background with some scatter.
        const psds = spectrum().map((p, i) => p*(1 + 0.05*Math.sin(i*1.7)))
        for (let i = 17; i <= 23; i++) {
            psds[i] *= 8
        }
        const through = fitBackground(bins, psds, 1, 30)!
        const beneath = fitBackground(bins, psds, 1, 30, true)!
        expect(through.powerAt(10)).toBeGreaterThan(0.012)
        expect(beneath.powerAt(10)).toBeCloseTo(0.01, 3)
        expect(beneath.powerAt(2)).toBeCloseTo(0.25, 1)
        // The scatter is still reported over the whole window.
        expect(beneath.bins).toEqual(through.bins)
    })

    it('leaves a spectrum with no rhythm as it is when rejecting peaks', () => {
        const background = fitBackground(bins, spectrum(), 0.5, 30, true)
        expect(background?.powerAt(2)).toBeCloseTo(0.25, 6)
        expect(background?.powerAt(10)).toBeCloseTo(0.01, 6)
    })
})

describe('dominantPeak', () => {
    it('finds the bin rising above the background, not the window edge', () => {
        // Some scatter, so the window has a spread to measure the rise against.
        const psds = spectrum().map((p, i) => p*(1 + 0.05*Math.sin(i*1.7)))
        psds[20] *= 4
        expect(dominantPeak(bins, psds, fitBackground(bins, psds, 0.5, 30))).toBe(10)
    })

    it('has no peak on a smooth background', () => {
        const psds = spectrum().map((p, i) => p*(1 + 0.05*Math.sin(i*1.7)))
        expect(dominantPeak(bins, psds, fitBackground(bins, psds, 0.5, 30))).toBeNull()
    })
})

describe('dominantPeak on a single spectral estimate', () => {
    // The scatter of a range holding one estimate: each bin's power exponentially distributed about its mean.
    let seed = 17
    const uniform = () => {
        seed = (seed*1664525 + 1013904223) % 4294967296
        return (seed + 1)/4294967297
    }
    const estimate = () => spectrum().map(p => -p*Math.log(uniform()))

    it('finds a rhythm 40 times above the background', () => {
        let found = 0
        for (let round = 0; round < 50; round++) {
            const psds = estimate()
            psds[16] = 40/(8*8)
            if (dominantPeak(bins, psds, fitBackground(bins, psds, 0.5, 30)) === 8) {
                found++
            }
        }
        expect(found).toBeGreaterThan(40)
    })

    it('seldom finds one in plain background', () => {
        let found = 0
        for (let round = 0; round < 200; round++) {
            const psds = estimate()
            if (dominantPeak(bins, psds, fitBackground(bins, psds, 0.5, 30)) !== null) {
                found++
            }
        }
        expect(found).toBeLessThan(12)
    })
})

describe('dominantPeak by power', () => {
    // Some scatter, so the window has a spread to measure a rise against.
    const scattered = (extra: Record<number, number> = {}) => spectrum(extra).map((p, i) => p*(1 + 0.05*Math.sin(i*1.7)))

    it('finds the peak holding the most power, not the one standing highest above the background', () => {
        // A delta peak far larger in power, and a beta peak standing further above the falling background.
        const psds = scattered({ 4: 3, 56: 0.02 })
        const background = fitBackground(bins, psds, 0.5, 30)
        expect(dominantPeak(bins, psds, background, 'power')).toBe(2)
        expect(dominantPeak(bins, psds, background)).toBe(28)
    })

    it('has no peak where none stands clear of the background, whatever is tallest', () => {
        const psds = scattered()
        expect(dominantPeak(bins, psds, fitBackground(bins, psds, 0.5, 30), 'power')).toBeNull()
    })
})

describe('elevatedBand', () => {
    const scatter = (i: number) => 1 + 0.05*Math.sin(i*1.7)

    it('finds the band lifted above the background, with how far', () => {
        const psds = spectrum().map((p, i) => p*scatter(i)*(bins[i] >= 8 && bins[i] < 13 ? 2 : 1))
        const band = elevatedBand(bins, fitBackground(bins, psds, 0.5, 30), [4, 8, 13, 30])
        expect(band?.index).toBe(2)
        expect(band?.excess).toBeGreaterThan(1.5)
    })

    it('counts a narrow peak in a wide band at its full height', () => {
        const psds = spectrum().map((p, i) => p*scatter(i))
        // One bin of the beta band's 34 at 30 times the background.
        psds[39] *= 30
        const background = fitBackground(bins, psds, 0.5, 30)!
        const band = elevatedBand(bins, background, [4, 8, 13, 30])
        expect(band?.index).toBe(3)
        // About (33 + 30)/34; a mean of the bins' log ratios would put it near 1.1.
        expect(band?.excess).toBeGreaterThan(1.5)
    })

    it('asks more of a band whose bins share fewer estimates', () => {
        const psds = spectrum().map((p, i) => p*scatter(i)*(bins[i] >= 8 && bins[i] < 13 ? 1.12 : 1))
        const background = fitBackground(bins, psds, 0.5, 30)!
        const [, , alpha] = bandExcesses(bins, background, [4, 8, 13, 30])
        const [, , padded] = bandExcesses(bins, background, [4, 8, 13, 30], 8)
        // The same excess, read from a quarter as many estimates, stands out half as far.
        expect(padded!.excess).toBeCloseTo(alpha!.excess, 10)
        expect(padded!.score).toBeCloseTo(alpha!.score/2, 6)
    })

    it('reads plain background as holding the background\'s power, however skewed its scatter', () => {
        // The scatter of a single spectral estimate: each bin's power is exponentially distributed about its mean,
        // which puts the mean of the bins 1.4 times above their median.
        let seed = 5
        const uniform = () => {
            seed = (seed*1664525 + 1013904223) % 4294967296
            return (seed + 1)/4294967297
        }
        let total = 0
        const rounds = 50
        for (let round = 0; round < rounds; round++) {
            const psds = spectrum().map(p => -p*Math.log(uniform()))
            const excesses = bandExcesses(bins, fitBackground(bins, psds, 0.5, 30)!, [4, 8, 13, 30])
            total += excesses.reduce((sum, band) => sum + band!.excess, 0)/excesses.length
        }
        expect(total/rounds).toBeGreaterThan(0.85)
        expect(total/rounds).toBeLessThan(1.15)
    })

    it('has no band on a smooth background or without bands', () => {
        const psds = spectrum().map((p, i) => p*scatter(i))
        const background = fitBackground(bins, psds, 0.5, 30)
        expect(elevatedBand(bins, background, [4, 8, 13, 30])).toBeNull()
        expect(elevatedBand(bins, background, [])).toBeNull()
    })
})

describe('detrend', () => {
    it('removes a line and reads missing samples as lying on it', () => {
        const data = new Float32Array([1, 3, NaN, 7, 9])
        expect(Array.from(detrend(data))).toEqual([0, 0, 0, 0, 0])
    })

    it('returns zeros for a segment with no samples present', () => {
        expect(Array.from(detrend(new Float32Array([NaN, NaN])))).toEqual([0, 0])
    })
})
