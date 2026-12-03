import { afterEach, describe, expect, it, vi } from 'vitest'
import WebGlPlot from '../src/components/plots/biosignal/WebGlPlot'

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
