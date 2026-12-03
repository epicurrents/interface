/**
 * Unit tests for the colour an EEG channel's trace is drawn in, which the plot and the channel survey share.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { isChromatic, traceColor } from '#app/modules/eeg/traceColor'
import type { SettingsColor } from '@epicurrents/core/types'

const black: SettingsColor = [0, 0, 0, 1]
const red: SettingsColor = [0.75, 0, 0, 1]
const sin: SettingsColor = [0.5, 0, 0, 1]
const dex: SettingsColor = [0, 0, 0.5, 1]
const trace = (colorSides: boolean) => ({
    color: { default: black, dex, ekg: red, eeg: black, mid: undefined, sin },
    colorSides,
})

describe('traceColor', () => {
    it('draws a channel in its modality colour', () => {
        expect(traceColor({ modality: 'ekg' }, trace(false))).toBe(red)
        expect(traceColor({ laterality: 's', modality: 'eeg' }, trace(false))).toBe(black)
    })

    it('draws an EEG channel in its side colour with sides coloured', () => {
        expect(traceColor({ laterality: 's', modality: 'eeg' }, trace(true))).toBe(sin)
        expect(traceColor({ laterality: 'd', modality: 'eeg' }, trace(true))).toBe(dex)
        // Sides apply to EEG only.
        expect(traceColor({ laterality: 's', modality: 'ekg' }, trace(true))).toBe(red)
    })

    it('falls back to the default colour', () => {
        expect(traceColor({ modality: 'sao2' }, trace(false))).toBe(black)
        expect(traceColor({ laterality: 'z', modality: 'eeg' }, trace(true))).toBe(black)
        expect(traceColor({ modality: 'ekg' }, trace(false), true)).toBe(black)
    })
})

describe('isChromatic', () => {
    it('tells a colour from a grey', () => {
        expect(isChromatic(red)).toBe(true)
        expect(isChromatic(black)).toBe(false)
        expect(isChromatic([0.5, 0.5, 0.5, 0.3])).toBe(false)
    })
})
