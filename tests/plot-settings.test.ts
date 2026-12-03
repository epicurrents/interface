/**
 * Tests of how a module's settings name its plot and the width of its traces.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { modulePlotRenderer, traceWidthFor } from '../src/util/plot-settings'
import type { BiosignalPlotRenderer } from '../src/types/plot'

describe('modulePlotRenderer', () => {
    it('is auto without settings, without a renderer and for a renderer it does not know', () => {
        expect(modulePlotRenderer()).toBe('auto')
        expect(modulePlotRenderer(null)).toBe('auto')
        expect(modulePlotRenderer({})).toBe('auto')
        expect(modulePlotRenderer({ plotRenderer: 'svg' as BiosignalPlotRenderer })).toBe('auto')
    })

    it('leaves auto alone while every trace is one pixel wide', () => {
        expect(modulePlotRenderer({ plotRenderer: 'auto', trace: { width: 1 } })).toBe('auto')
        expect(modulePlotRenderer({ plotRenderer: 'auto', trace: { width: { eeg: 1, default: 1 } } })).toBe('auto')
        expect(modulePlotRenderer({ plotRenderer: 'auto', trace: { width: {} } })).toBe('auto')
    })

    it('turns auto into canvas where a trace is wider than one pixel', () => {
        expect(modulePlotRenderer({ plotRenderer: 'auto', trace: { width: 2 } })).toBe('canvas')
        expect(modulePlotRenderer({ trace: { width: 1.5 } })).toBe('canvas')
        expect(modulePlotRenderer({ trace: { width: { eeg: 1, ekg: 2 } } })).toBe('canvas')
    })

    it('lets a named renderer stand whatever the width', () => {
        expect(modulePlotRenderer({ plotRenderer: 'webgl', trace: { width: 3 } })).toBe('webgl')
        expect(modulePlotRenderer({ plotRenderer: 'canvas', trace: { width: 1 } })).toBe('canvas')
    })

    it('reads a width that is no width as one pixel', () => {
        expect(modulePlotRenderer({ trace: { width: NaN } })).toBe('auto')
        expect(modulePlotRenderer({ trace: { width: { eeg: -4 } } })).toBe('auto')
    })
})

describe('traceWidthFor', () => {
    it('answers a single value for every channel type', () => {
        expect(traceWidthFor(2)).toBe(2)
        expect(traceWidthFor(2, 'eeg')).toBe(2)
    })

    it('answers the value of the type, then the default, then one pixel', () => {
        expect(traceWidthFor({ default: 2, ekg: 3 }, 'ekg')).toBe(3)
        expect(traceWidthFor({ default: 2, ekg: 3 }, 'eeg')).toBe(2)
        expect(traceWidthFor({ default: 2, ekg: 3 })).toBe(2)
        expect(traceWidthFor({ ekg: 3 }, 'eeg')).toBe(1)
    })

    it('answers one pixel where the setting is missing or no width', () => {
        expect(traceWidthFor(undefined)).toBe(1)
        expect(traceWidthFor(null, 'eeg')).toBe(1)
        expect(traceWidthFor(0)).toBe(1)
        expect(traceWidthFor(-2)).toBe(1)
        expect(traceWidthFor(NaN)).toBe(1)
    })
})
