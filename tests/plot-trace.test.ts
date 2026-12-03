import { describe, expect, it } from 'vitest'
import PlotColor from '../src/components/plots/biosignal/PlotColor'
import PlotTrace from '../src/components/plots/biosignal/PlotTrace'
import type { BiosignalPlot, BiosignalTrace } from '../src/types/plot'

const newTrace = (): BiosignalTrace => {
    return new PlotTrace({} as BiosignalPlot, new PlotColor(0, 0, 0, 1), 4, 100, 250, 1, 1, 1, 0, 0.5)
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

describe('plot trace reduced to pixel columns', () => {
    /** A trace with room for eight datapoints, spread over the plot width, reduced to `columns`. */
    const reduced = (columns: number, viewRange = 0, samplingRate = 250) => {
        return new PlotTrace(
            {} as BiosignalPlot, new PlotColor(0, 0, 0, 1), 8, 100, samplingRate, 1, 1, 1, 0, 0.5, viewRange, columns
        )
    }
    const values = (trace: BiosignalTrace) => Array.from(trace.xy).filter((_value, index) => index%2)

    it('draws the lowest and the highest value of each column in the order they occur', () => {
        const trace = reduced(2)
        trace.setData(new Float32Array([1, 5, -2, 3, 0, -4, 9, 2]))
        expect(trace.length).toBe(4)
        expect(trace.pointCount).toBe(4)
        expect(values(trace)).toEqual([5, -2, -4, 9])
        expect(Array.from(trace.xy).filter((_value, index) => !(index%2))).toEqual([-0.75, -0.25, 0.25, 0.75])
    })

    it('draws every datapoint where a column holds no more than two', () => {
        const trace = reduced(4)
        trace.setData(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]))
        expect(trace.length).toBe(8)
        expect(values(trace)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    })

    it('answers the datapoints it was given, not its vertices', () => {
        const trace = reduced(2)
        const data = new Float32Array([1, 5, -2, 3, 0, -4, 9, 2])
        trace.setData(data)
        expect(Array.from(trace.getData())).toEqual(Array.from(data))
        trace.setData(new Float32Array([7, 8]))
        expect(Array.from(trace.getData())).toEqual([7, 8, 0, 0, 0, 0, 0, 0])
    })

    it('ends its line where the data ends', () => {
        const trace = reduced(2)
        trace.setData(new Float32Array([1, 5, -2, 3, 0, -4, 9, 2]))
        trace.setData(new Float32Array([4, 6, 2]))
        expect(trace.pointCount).toBe(2)
        expect(values(trace)).toEqual([6, 2, 0, 0])
        trace.setData(new Float32Array(0))
        expect(trace.pointCount).toBe(0)
    })

    it('keeps a gap in the signal a gap in the line', () => {
        const trace = reduced(2)
        trace.setData(new Float32Array([NaN, 3, NaN, 1, NaN, NaN, NaN, NaN]))
        expect(values(trace)).toEqual([3, 1, NaN, NaN])
    })

    it('places the columns by time where the view duration is known', () => {
        // Four seconds at two datapoints a second: eight datapoints span the view, and the ninth lies past it.
        const trace = new PlotTrace(
            {} as BiosignalPlot, new PlotColor(0, 0, 0, 1), 9, 100, 2, 1, 1, 1, 0, 0.5, 4, 2
        )
        trace.setData(new Float32Array([1, 5, -2, 3, 0, -4, 9, 2, 100]))
        expect(values(trace)).toEqual([5, -2, -4, 9])
        expect(trace.pointsPerSecond).toBe(1)
        expect(trace.getData()[8]).toBe(100)
    })

    it('counts its vertices per second of signal', () => {
        expect(newTrace().pointsPerSecond).toBe(250)
        // Eight datapoints at 250 a second drawn as four vertices.
        expect(reduced(2).pointsPerSecond).toBe(125)
    })

    it('fills with one value', () => {
        const trace = reduced(2)
        trace.setData(3)
        expect(values(trace)).toEqual([3, 3, 3, 3])
        expect(Array.from(trace.getData())).toEqual([3, 3, 3, 3, 3, 3, 3, 3])
    })
})
