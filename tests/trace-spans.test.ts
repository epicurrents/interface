import { describe, expect, it } from 'vitest'
import PlotColor from '../src/components/plots/biosignal/PlotColor'
import { traceDrawSpans } from '../src/util/trace-geometry'
import type { BiosignalTrace } from '../src/types/plot'

const base = new PlotColor(0, 0, 0, 1)
const red = new PlotColor(1, 0, 0, 1)
const blue = new PlotColor(0, 0, 1, 1)

/** A trace of ten vertices holding data, with the members the spans are read from. */
const trace = (members: Partial<BiosignalTrace> = {}) => {
    return { color: base, colorSegments: null, drawSpan: null, pointCount: 10, ...members } as BiosignalTrace
}

describe('the runs that draw a trace in one colour', () => {
    it('are one run over every vertex that holds data', () => {
        expect(traceDrawSpans(trace())).toEqual([{ color: base, count: 10, first: 0 }])
        expect(traceDrawSpans(trace({ pointCount: 6 }))).toEqual([{ color: base, count: 6, first: 0 }])
    })

    it('follow the draw span, clamped to the vertices that hold data', () => {
        expect(traceDrawSpans(trace({ drawSpan: [2, 7] }))).toEqual([{ color: base, count: 5, first: 2 }])
        expect(traceDrawSpans(trace({ drawSpan: [-3, 40] }))).toEqual([{ color: base, count: 10, first: 0 }])
    })

    it('are none where fewer than two vertices are left', () => {
        expect(traceDrawSpans(trace({ pointCount: 1 }))).toEqual([])
        expect(traceDrawSpans(trace({ drawSpan: [4, 5] }))).toEqual([])
        expect(traceDrawSpans(trace({ drawSpan: [8, 3] }))).toEqual([])
    })
})

describe('the runs that draw a trace with colour segments', () => {
    it('share the boundary vertex with the base colour around a segment', () => {
        expect(traceDrawSpans(trace({ colorSegments: [{ color: red, end: 6, start: 3 }] }))).toEqual([
            { color: base, count: 4, first: 0 },
            { color: red, count: 4, first: 3 },
            { color: base, count: 4, first: 6 },
        ])
    })

    it('leave out the base colour where a segment starts or ends the trace', () => {
        expect(traceDrawSpans(trace({ colorSegments: [
            { color: red, end: 4, start: 0 },
            { color: blue, end: 9, start: 4 },
        ] }))).toEqual([
            { color: red, count: 5, first: 0 },
            { color: blue, count: 6, first: 4 },
        ])
    })

    it('clamp a segment to the vertices that hold data and round a fractional bound', () => {
        expect(traceDrawSpans(trace({ colorSegments: [{ color: red, end: 30, start: 6.6 }], pointCount: 9 }))).toEqual([
            { color: base, count: 8, first: 0 },
            { color: red, count: 2, first: 7 },
        ])
    })

    it('draw the whole trace whatever the draw span says', () => {
        const spans = traceDrawSpans(trace({ colorSegments: [{ color: red, end: 6, start: 3 }], drawSpan: [4, 5] }))
        expect(spans[0].first).toBe(0)
        expect(spans[2].first + spans[2].count).toBe(10)
    })

    it('are none for a trace of a single vertex', () => {
        expect(traceDrawSpans(trace({ colorSegments: [{ color: red, end: 0, start: 0 }], pointCount: 1 }))).toEqual([])
    })
})
