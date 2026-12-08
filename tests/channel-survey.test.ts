/**
 * Unit tests for the channel survey's measures: amplitude and dominant frequency of a segment.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import {
    amplitudeInChannelUnit,
    isAmplitudeMarked,
    surveyFrequencyText,
    surveySignal,
    type SurveyOptions,
} from '#app/views/biosignal/channelSurvey'

const FS = 256
const options: SurveyOptions = { amplitude: 'peak-to-peak', maxFrequency: 30, minFrequency: 0.5 }

/** A sine of the given frequency and peak amplitude, with an optional DC offset, lasting `seconds`. */
const sine = (hz: number, peak: number, seconds = 4, offset = 0) => {
    const data = new Float32Array(FS*seconds)
    for (let i = 0; i < data.length; i++) {
        data[i] = offset + peak*Math.sin(2*Math.PI*hz*i/FS)
    }
    return data
}

/** A seeded pseudo-random generator, uniform in [0, 1), so a noise fixture is the same on every run. */
const random = (seed: number) => () => {
    seed = (seed*1664525 + 1013904223) % 4294967296
    return seed/4294967296
}

/**
 * Background whose power falls with frequency as EEG background does: white noise integrated with a leak, which is
 * flat below about 0.3 Hz and falls as 1/f² above it.
 */
const background = (peak: number, seconds: number, seed = 1) => {
    const next = random(seed)
    const data = new Float32Array(FS*seconds)
    let level = 0
    for (let i = 0; i < data.length; i++) {
        level = 0.993*level + (next() - 0.5)
        data[i] = level
    }
    const scale = peak/Math.max(...data.map(Math.abs))
    return data.map(v => v*scale)
}

const add = (a: Float32Array, b: Float32Array) => a.map((v, i) => v + b[i])

/** The measures of a segment none can be taken from. */
const NONE = { amplitude: null, band: null, frequency: null }

describe('surveySignal', () => {
    const bands = [
        { name: 'delta', symbol: 'δ', upperLimit: 4 },
        { name: 'theta', symbol: 'θ', upperLimit: 8 },
        { name: 'alpha', symbol: 'α', upperLimit: 13 },
        { name: 'beta', symbol: 'β', upperLimit: 30 },
    ]

    it('names the band lying furthest above the falling background', () => {
        const alpha = sine(10, 4e-6, 10)
        const { band } = surveySignal(add(background(50e-6, 10, 3), alpha), FS, { ...options, bands })
        expect(band?.name).toBe('alpha')
        expect(band?.symbol).toBe('α')
        expect(band?.excess).toBeGreaterThan(1)
    })

    it('names no band for background with no rhythm, however much delta it holds', () => {
        for (let seed = 1; seed <= 5; seed++) {
            expect(surveySignal(background(50e-6, 10, seed), FS, { ...options, bands }).band).toBeNull()
        }
    })

    it('has no band without bands or without power', () => {
        expect(surveySignal(sine(6, 10e-6), FS, options).band).toBeNull()
        expect(surveySignal(new Float32Array(FS*2), FS, { ...options, bands }).band).toBeNull()
    })

    it('falls back to the band name without a symbol', () => {
        const alpha = add(background(50e-6, 10, 3), sine(10, 4e-6, 10))
        const unnamed = bands.map(({ name, upperLimit }) => ({ name, upperLimit }))
        const { band } = surveySignal(alpha, FS, { ...options, bands: unnamed })
        expect(band).toMatchObject({ name: 'alpha', symbol: 'alpha' })
    })

    it('measures the peak-to-peak amplitude and the dominant frequency', () => {
        const { amplitude, frequency } = surveySignal(sine(10, 50e-6), FS, options)
        expect(amplitude).toBeCloseTo(100e-6, 7)
        expect(frequency).toBeCloseTo(10, 0)
    })

    it('measures the root mean square around the mean', () => {
        const { amplitude } = surveySignal(sine(10, 50e-6, 4, 20e-6), FS, { ...options, amplitude: 'rms' })
        expect(amplitude).toBeCloseTo(50e-6/Math.SQRT2, 7)
    })

    it('ignores a DC offset for the dominant frequency', () => {
        const { frequency } = surveySignal(sine(6, 10e-6, 4, 500e-6), FS, options)
        expect(frequency).toBeCloseTo(6, 0)
    })

    it('looks for the dominant frequency only within the window', () => {
        const data = sine(40, 100e-6)
        const slow = sine(4, 10e-6)
        for (let i = 0; i < data.length; i++) {
            data[i] += slow[i]
        }
        expect(surveySignal(data, FS, options).frequency).toBeCloseTo(4, 0)
        expect(surveySignal(data, FS, { ...options, maxFrequency: 50 }).frequency).toBeCloseTo(40, 0)
    })

    it('has no dominant frequency for background with no rhythm', () => {
        for (const seed of [1, 2, 3, 4, 5]) {
            expect(surveySignal(background(50e-6, 10, seed), FS, options).frequency).toBeNull()
        }
    })

    it('finds a rhythm on a falling background rather than the window edge', () => {
        for (const seed of [1, 2, 3, 4, 5]) {
            const data = add(background(50e-6, 10, seed), sine(9.5, 5e-6, 10))
            expect(surveySignal(data, FS, options).frequency).toBeCloseTo(9.5, 0)
        }
    })

    it('ignores a slow drift for the dominant frequency', () => {
        const drift = new Float32Array(FS*4).map((_, i) => 200e-6*i/(FS*4))
        expect(surveySignal(add(sine(6, 10e-6), drift), FS, options).frequency).toBeCloseTo(6, 0)
    })

    it('leaves gaps out of the amplitude', () => {
        const data = sine(10, 50e-6)
        data.fill(NaN, 100, 200)
        const { amplitude, frequency } = surveySignal(data, FS, options)
        expect(amplitude).toBeCloseTo(100e-6, 7)
        expect(frequency).toBeCloseTo(10, 0)
    })

    it('has no measures for a segment with no samples present', () => {
        expect(surveySignal(new Float32Array(), FS, options)).toEqual(NONE)
        expect(surveySignal(new Float32Array(10).fill(NaN), FS, options)).toEqual(NONE)
        expect(surveySignal(sine(10, 1), 0, options)).toEqual(NONE)
    })

    it('has no dominant frequency for a flat line', () => {
        const { amplitude, frequency } = surveySignal(new Float32Array(FS*2), FS, options)
        expect(amplitude).toBe(0)
        expect(frequency).toBeNull()
    })
})

describe('amplitudeInChannelUnit', () => {
    it('converts a voltage by the prefix of the channel unit', () => {
        expect(amplitudeInChannelUnit(85e-6, 'uV').value).toBeCloseTo(85, 9)
        expect(amplitudeInChannelUnit(85e-6, 'uV').unit).toBe('µV')
        expect(amplitudeInChannelUnit(1.5e-3, 'mV')).toEqual({ unit: 'mV', value: 1.5 })
    })

    it('leaves a value in another unit as it is', () => {
        expect(amplitudeInChannelUnit(42, '%')).toEqual({ unit: '%', value: 42 })
    })
})

describe('isAmplitudeMarked', () => {
    it('compares a voltage to the limit in microvolts as the mark asks', () => {
        expect(isAmplitudeMarked(49.9, 'µV', 'below', 50)).toBe(true)
        expect(isAmplitudeMarked(50, 'µV', 'below', 50)).toBe(false)
        expect(isAmplitudeMarked(50, 'µV', 'at-or-below', 50)).toBe(true)
        expect(isAmplitudeMarked(50, 'µV', 'at-or-above', 50)).toBe(true)
        expect(isAmplitudeMarked(50, 'µV', 'above', 50)).toBe(false)
        expect(isAmplitudeMarked(50.1, 'µV', 'above', 50)).toBe(true)
    })

    it('converts another voltage unit to microvolts', () => {
        expect(isAmplitudeMarked(0.05, 'mV', 'at-or-above', 50)).toBe(true)
        expect(isAmplitudeMarked(0.3, 'mV', 'at-or-above', 300)).toBe(true)
        expect(isAmplitudeMarked(0.3, 'mV', 'below', 300)).toBe(false)
    })

    it('marks nothing when off, without an amplitude or in a unit other than a voltage', () => {
        expect(isAmplitudeMarked(80, 'µV', 'off', 50)).toBe(false)
        expect(isAmplitudeMarked(null, 'µV', 'above', 50)).toBe(false)
        expect(isAmplitudeMarked(80, 'fT', 'above', 50)).toBe(false)
    })
})

describe('isAmplitudeMarked before rounding', () => {
    it('compares the measured amplitude, not the one rounded for display', () => {
        expect(isAmplitudeMarked(49.7, 'µV', 'at-or-above', 50)).toBe(false)
        expect(isAmplitudeMarked(49.7, 'µV', 'below', 50)).toBe(true)
        expect(isAmplitudeMarked(50.04, 'µV', 'above', 50)).toBe(true)
    })
})

describe('surveyFrequencyText', () => {
    it('keeps the half hertz below 10 Hz, where a step of it is a large part of the frequency', () => {
        expect(surveyFrequencyText(8.5)).toBe('8.5')
        expect(surveyFrequencyText(0.5)).toBe('0.5')
        expect(surveyFrequencyText(9.75)).toBe('9.8')
    })
    it('shows a whole frequency below 10 Hz without a decimal', () => {
        expect(surveyFrequencyText(8)).toBe('8')
        expect(surveyFrequencyText(9.96)).toBe('10')
    })
    it('rounds to the whole hertz from 10 Hz on', () => {
        expect(surveyFrequencyText(10)).toBe('10')
        expect(surveyFrequencyText(12.5)).toBe('13')
        expect(surveyFrequencyText(24.25)).toBe('24')
    })
})
