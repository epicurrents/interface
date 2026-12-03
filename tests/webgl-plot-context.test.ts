import { afterEach, describe, expect, it, vi } from 'vitest'
import { Log } from 'scoped-event-log'
import CanvasPlot from '../src/components/plots/biosignal/CanvasPlot'
import WebGlPlot from '../src/components/plots/biosignal/WebGlPlot'
import { biosignalPlotProvider } from '../src/store/biosignalPlots'
import type { BiosignalPlot } from '../src/types/plot'

/** The plot with its remembered availability open to the test. */
const plotClass = WebGlPlot as unknown as { _available: boolean | null }

/** A context with the members the plot calls while setting itself up. */
const fakeContext = () => {
    const calls = new Proxy({} as Record<string, unknown>, {
        get: (target, name: string) => {
            if (!(name in target)) {
                target[name] = name === 'getExtension' ? vi.fn(() => null) : vi.fn(() => ({}))
            }
            return target[name]
        },
    })
    return calls as unknown as WebGLRenderingContext
}

afterEach(() => {
    vi.restoreAllMocks()
    plotClass._available = null
})

describe('a browser that gives no WebGL context', () => {
    it('constructs a plot that reports and does not throw', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
        const plot = new WebGlPlot()
        expect(() => {
            plot.addTo(document.createElement('div'))
            plot.update()
            plot.clearAll()
            plot.resetViewport()
        }).not.toThrow()
        expect(plot.traces).toEqual([])
        expect(WebGlPlot.isAvailable()).toBe(false)
    })

    it('constructs a plot where asking for the context throws', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
            throw new Error('refused')
        })
        expect(() => new WebGlPlot()).not.toThrow()
        expect(WebGlPlot.isAvailable()).toBe(false)
    })

    it('answers availability from one try', () => {
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
        expect(WebGlPlot.isAvailable()).toBe(false)
        expect(WebGlPlot.isAvailable()).toBe(false)
        expect(getContext).toHaveBeenCalledTimes(1)
    })
})

describe('a browser that gives a WebGL context', () => {
    it('reports it as available', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext as never)
        expect(WebGlPlot.isAvailable()).toBe(true)
        expect(() => new WebGlPlot()).not.toThrow()
    })
})

describe('a plot that loses its WebGL context', () => {
    /** Tell `plot` that the context of its canvas is lost. */
    const loseContext = (plot: WebGlPlot) => {
        (plot as unknown as { _canvas: HTMLCanvasElement })._canvas.dispatchEvent(new Event('webglcontextlost'))
    }

    it('takes a new context and calls no failure handler where the browser gives one', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext as never)
        vi.spyOn(Log, 'warn').mockImplementation(() => undefined as never)
        const failed = vi.fn()
        const plot = new WebGlPlot()
        plot.onContextFailure(failed)
        loseContext(plot)
        expect(failed).not.toHaveBeenCalled()
        expect(WebGlPlot.isAvailable()).toBe(true)
    })

    it('calls the failure handler where the browser gives no new context', () => {
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext as never)
        vi.spyOn(Log, 'error').mockImplementation(() => undefined as never)
        vi.spyOn(Log, 'warn').mockImplementation(() => undefined as never)
        const failed = vi.fn()
        const plot = new WebGlPlot()
        plot.onContextFailure(failed)
        getContext.mockReturnValue(null)
        loseContext(plot)
        expect(failed).toHaveBeenCalledTimes(1)
        expect(WebGlPlot.isAvailable()).toBe(false)
        expect(() => {
            plot.update()
            plot.clearAll()
        }).not.toThrow()
    })

    it('leaves auto answering the canvas plot, announced once, after the provider is told', () => {
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext as never)
        vi.spyOn(Log, 'error').mockImplementation(() => undefined as never)
        const warn = vi.spyOn(Log, 'warn').mockImplementation(() => undefined as never)
        const lost = vi.fn()
        const take = biosignalPlotProvider(new Map<string, BiosignalPlot | null>(), lost)
        const webGlPlot = take('auto')
        expect(webGlPlot).toBeInstanceOf(WebGlPlot)
        getContext.mockReturnValue(null)
        warn.mockClear()
        loseContext(webGlPlot as WebGlPlot)
        expect(lost).toHaveBeenCalledTimes(1)
        const canvasPlot = take('auto')
        expect(canvasPlot).toBeInstanceOf(CanvasPlot)
        expect(take('auto')).toBe(canvasPlot)
        expect(warn.mock.calls.filter(call => call[2] && 'announce' in (call[2] as object))).toHaveLength(1)
        expect(take('webgl')).toBe(webGlPlot)
    })
})
