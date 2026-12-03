/**
 * Tests of the choice between the WebGL and the canvas plot.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Log } from 'scoped-event-log'
import CanvasPlot from '../src/components/plots/biosignal/CanvasPlot'
import WebGlPlot from '../src/components/plots/biosignal/WebGlPlot'
import { BIOSIGNAL_PLOT_KEYS, biosignalPlotProvider, resolvePlotRenderer } from '../src/store/biosignalPlots'
import type { BiosignalPlot } from '../src/types/plot'

/** A provider over an empty set of plots, in a browser that does or does not give out a WebGL context. */
const providerWhereWebGlIs = (available: boolean) => {
    vi.spyOn(WebGlPlot, 'isAvailable').mockReturnValue(available)
    const plots = new Map<string, BiosignalPlot | null>()
    return { plots, take: biosignalPlotProvider(plots) }
}

let warn: ReturnType<typeof vi.spyOn>

beforeEach(() => {
    // Neither plot gets a context here; each reports that and is still the plot that was chosen.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(Log, 'error').mockImplementation(() => undefined as never)
    warn = vi.spyOn(Log, 'warn').mockImplementation(() => undefined as never)
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('with WebGL present', () => {
    it('answers the WebGL plot for auto and for no argument', () => {
        const { plots, take } = providerWhereWebGlIs(true)
        const plot = take()
        expect(plot).toBeInstanceOf(WebGlPlot)
        expect(take('auto')).toBe(plot)
        expect(plots.get(BIOSIGNAL_PLOT_KEYS.webgl)).toBe(plot)
        expect(plots.has(BIOSIGNAL_PLOT_KEYS.canvas)).toBe(false)
        expect(warn).not.toHaveBeenCalled()
    })

    it('answers the WebGL plot for webgl', () => {
        const { take } = providerWhereWebGlIs(true)
        expect(take('webgl')).toBeInstanceOf(WebGlPlot)
        expect(take('webgl')).toBe(take('auto'))
    })

    it('answers the canvas plot for canvas, beside the WebGL plot and without a warning', () => {
        const { plots, take } = providerWhereWebGlIs(true)
        const webgl = take('webgl')
        const canvas = take('canvas')
        expect(canvas).toBeInstanceOf(CanvasPlot)
        expect(take('canvas')).toBe(canvas)
        expect(plots.get(BIOSIGNAL_PLOT_KEYS.canvas)).toBe(canvas)
        expect(plots.get(BIOSIGNAL_PLOT_KEYS.webgl)).toBe(webgl)
        expect(warn).not.toHaveBeenCalled()
    })
})

describe('with WebGL absent', () => {
    it('answers the canvas plot for auto and announces it once', () => {
        const { plots, take } = providerWhereWebGlIs(false)
        const plot = take()
        expect(plot).toBeInstanceOf(CanvasPlot)
        expect(take('auto')).toBe(plot)
        expect(take()).toBe(plot)
        expect(plots.get(BIOSIGNAL_PLOT_KEYS.canvas)).toBe(plot)
        expect(plots.has(BIOSIGNAL_PLOT_KEYS.webgl)).toBe(false)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn.mock.calls[0][2]).toEqual({ announce: true })
    })

    it('announces a fallback that follows a canvas plot asked for by name', () => {
        const { take } = providerWhereWebGlIs(false)
        const plot = take('canvas')
        expect(warn).not.toHaveBeenCalled()
        expect(take('auto')).toBe(plot)
        expect(warn).toHaveBeenCalledTimes(1)
    })

    it('answers the WebGL plot for webgl, as asked', () => {
        const { take } = providerWhereWebGlIs(false)
        expect(take('webgl')).toBeInstanceOf(WebGlPlot)
        expect(warn).not.toHaveBeenCalled()
    })
})

describe('resolvePlotRenderer', () => {
    it('resolves auto by the availability of WebGL and leaves a named renderer alone', () => {
        const available = vi.spyOn(WebGlPlot, 'isAvailable').mockReturnValue(true)
        expect(resolvePlotRenderer('auto')).toBe('webgl')
        expect(resolvePlotRenderer('canvas')).toBe('canvas')
        available.mockReturnValue(false)
        expect(resolvePlotRenderer('auto')).toBe('canvas')
        expect(resolvePlotRenderer('webgl')).toBe('webgl')
    })
})
