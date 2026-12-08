/**
 * Amplitude, dominant frequency and elevated frequency band of a signal segment.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { fftAnalysis } from '@epicurrents/core/util'
import { detrend, dominantPeak, elevatedBand, fitBackground, type SpectralBackground } from './spectrum'

/** How a segment's amplitude is measured: the full excursion, or the root mean square around the mean. */
export type SurveyAmplitudeMode = 'peak-to-peak' | 'rms'

/** How a channel's amplitude is compared to a limit to mark it, or `off` for no mark. */
export type SurveyAmplitudeMark = 'off' | 'below' | 'at-or-below' | 'at-or-above' | 'above'

/** A frequency band, from the previous band's upper limit (0 Hz for the first) to its own. */
export type SurveyBand = {
    name: string
    /** Short symbol of the band, such as `α`. */
    symbol?: string
    /** Upper limit of the band in Hz (excluded). */
    upperLimit: number
}

/** The measures of one channel's segment; a measure that cannot be taken from the data is null. */
export type SurveyMeasures = {
    /** Amplitude in the signal's own unit. */
    amplitude: number | null
    /**
     * The band holding the most power over the spectrum's falling background within the frequency window, and how
     * many times the background's power it holds; null when no band stands out.
     */
    band: { excess: number, name: string, symbol: string } | null
    /** Frequency of the rhythm standing highest above the spectrum's falling background within the window, in Hz. */
    frequency: number | null
}

export type SurveyOptions = {
    amplitude: SurveyAmplitudeMode
    /** Frequency bands, in ascending order, the elevated band is chosen from; none leaves the segment without one. */
    bands?: SurveyBand[]
    /** Highest frequency the dominant frequency is looked for at, in Hz (included). */
    maxFrequency: number
    /** Lowest frequency the dominant frequency is looked for at, in Hz (included); keep it above 0 to skip DC. */
    minFrequency: number
}

/** Multipliers from a voltage in volts, which signal data carries, to the prefixed unit a channel names. */
const VOLT_PREFIXES: Record<string, number> = { nV: 1e9, uV: 1e6, µV: 1e6, mV: 1e3, V: 1 }

/**
 * Express an amplitude measured from signal data in the unit the channel names. Signal data carries voltages in volts,
 * so a voltage unit is converted by its prefix; a value in any other unit is shown as it is.
 * @param amplitude - Amplitude as measured from the signal data.
 * @param unit - The channel's unit, e.g. `uV`.
 * @returns The value in the channel's unit, and the unit to show it with (`uV` shown as `µV`).
 */
export function amplitudeInChannelUnit (amplitude: number, unit: string) {
    const multiplier = VOLT_PREFIXES[unit] ?? 1
    return { unit: unit === 'uV' ? 'µV' : unit, value: amplitude*multiplier }
}

/**
 * A dominant frequency as shown in the survey, without its unit. Below 10 Hz the value keeps one decimal, since the
 * spectrum's half-hertz steps are a large part of a slow rhythm's frequency; from 10 Hz on it is rounded to the whole
 * hertz to keep the column narrow. A whole value shows no decimal.
 * @param frequency - The frequency in Hz.
 */
export function surveyFrequencyText (frequency: number) {
    const text = frequency.toFixed(1)
    if (Number(text) >= 10) {
        return frequency.toFixed(0)
    }
    return text.endsWith('.0') ? text.slice(0, -2) : text
}

/**
 * Whether an amplitude is marked by its comparison to a limit in microvolts. The amplitude is compared as measured,
 * before it is rounded for display, so a value shown equal to the limit may still fall on either side of it. Only a
 * voltage can be compared to the limit.
 * @param amplitude - The measured amplitude, in the unit the channel names; null for none.
 * @param unit - The channel's unit, e.g. `uV`.
 * @param mark - How the amplitude is compared to the limit.
 * @param limit - The limit in microvolts.
 */
export function isAmplitudeMarked (amplitude: number | null, unit: string, mark: SurveyAmplitudeMark, limit: number) {
    const multiplier = VOLT_PREFIXES[unit]
    if (amplitude === null || mark === 'off' || !multiplier || !Number.isFinite(limit)) {
        return false
    }
    // Rounded to a nanovolt, which no limit is set finer than, so a conversion's rounding error does not split a tie.
    const microvolts = Math.round(amplitude*1e9/multiplier)/1e3
    switch (mark) {
        case 'below':
            return microvolts < limit
        case 'at-or-below':
            return microvolts <= limit
        case 'at-or-above':
            return microvolts >= limit
        case 'above':
            return microvolts > limit
    }
}

/**
 * Measure a segment's amplitude, dominant frequency and elevated frequency band.
 *
 * Missing samples (NaN, a gap in the recording) are left out of the amplitude and read as the segment's trend for the
 * spectrum. A segment with no samples, or none present, has no measures. A segment whose spectrum has no peak standing
 * out from its falling trend within the frequency window, a flat line or background with no rhythm say, has no dominant
 * frequency.
 * @param data - The segment's samples.
 * @param samplingRate - Sampling rate of the segment in Hz.
 * @param options - Which amplitude to take and where to look for the dominant frequency.
 */
export function surveySignal (data: Float32Array, samplingRate: number, options: SurveyOptions): SurveyMeasures {
    const none = { amplitude: null, band: null, frequency: null }
    if (!data.length || !samplingRate) {
        return none
    }
    let min = Infinity
    let max = -Infinity
    let sum = 0
    let count = 0
    for (let i = 0; i < data.length; i++) {
        const v = data[i]
        if (Number.isNaN(v)) {
            continue
        }
        min = Math.min(min, v)
        max = Math.max(max, v)
        sum += v
        count++
    }
    if (!count) {
        return none
    }
    const mean = sum / count
    let amplitude: number
    if (options.amplitude === 'rms') {
        let squares = 0
        for (let i = 0; i < data.length; i++) {
            if (!Number.isNaN(data[i])) {
                squares += (data[i] - mean)**2
            }
        }
        amplitude = Math.sqrt(squares / count)
    } else {
        amplitude = max - min
    }
    const { bandwidth, frequencyBins, psds, resolution } = fftAnalysis(detrend(data), samplingRate)
    const background = fitBackground(frequencyBins, psds, options.minFrequency, options.maxFrequency)
    return {
        amplitude,
        band: namedBand(frequencyBins, background, options.bands ?? [], resolution ? bandwidth/resolution : 2),
        frequency: dominantPeak(frequencyBins, psds, background),
    }
}

/**
 * The band holding the most power over the fitted background, by its name and symbol, or null when none stands out.
 * @param frequencyBins - Frequency of each bin in Hz, ascending.
 * @param background - The background fitted to the frequency window.
 * @param bands - The bands, in ascending order.
 * @param binsPerEstimate - Number of neighbouring bins that share one estimate.
 */
function namedBand (
    frequencyBins: number[],
    background: SpectralBackground | null,
    bands: SurveyBand[],
    binsPerEstimate: number,
) {
    const band = elevatedBand(frequencyBins, background, bands.map(b => b.upperLimit), binsPerEstimate)
    if (!band) {
        return null
    }
    const { name, symbol } = bands[band.index]
    return { excess: band.excess, name, symbol: symbol ?? name }
}
