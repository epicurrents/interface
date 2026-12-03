import { describe, expect, it } from 'vitest'
import PlotColor from '../src/components/plots/biosignal/PlotColor'
import WebGlPlotTrace from '../src/components/plots/biosignal/WebGlPlotTrace'
import type { BiosignalPlot, BiosignalTrace } from '../src/types/plot'

const newTrace = (): BiosignalTrace => {
    return new WebGlPlotTrace({} as BiosignalPlot, new PlotColor(0, 0, 0, 1), 4, 100, 250, 1, 1, 1, 0, 0.5)
}

describe('plot trace', () => {
    it('is one pixel wide until a width is set', () => {
        const trace = newTrace()
        expect(trace.width).toBe(1)
        trace.width = 2.5
        expect(trace.width).toBe(2.5)
    })

    it('carries no buffer handle before a WebGL plot takes it', () => {
        expect(newTrace().buffer).toBeUndefined()
    })

    it('holds its line as x,y pairs across the plot width', () => {
        const trace = newTrace()
        trace.setData(new Float32Array([1, 2, 3, 4]))
        expect(Array.from(trace.xy)).toEqual([-1, 1, -0.5, 2, 0, 3, 0.5, 4])
    })
})
