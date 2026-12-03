import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CanvasPlot from '../src/components/plots/biosignal/CanvasPlot'
import PlotColor from '../src/components/plots/biosignal/PlotColor'
import WebGlPlotTrace from '../src/components/plots/biosignal/WebGlPlotTrace'
import type { BiosignalPlot } from '../src/types/plot'

/** One stroke as the context saw it: the points of its path and the style it was stroked with. */
type Stroke = { lineJoin: string, lineWidth: number, path: [string, number, number][], strokeStyle: string }

/** A 2D context that keeps every stroke and every cleared rectangle. */
const recordingContext = () => {
    const strokes = [] as Stroke[]
    const cleared = [] as number[][]
    let path = [] as Stroke['path']
    const context = {
        lineJoin: 'miter',
        lineWidth: 1,
        strokeStyle: '#000',
        beginPath: () => {
            path = []
        },
        clearRect: (...rect: number[]) => {
            cleared.push(rect)
        },
        lineTo: (x: number, y: number) => {
            path.push(['line', x, y])
        },
        moveTo: (x: number, y: number) => {
            path.push(['move', x, y])
        },
        stroke: () => {
            strokes.push({
                lineJoin: context.lineJoin,
                lineWidth: context.lineWidth,
                path,
                strokeStyle: context.strokeStyle,
            })
        },
    }
    return { cleared, context, strokes }
}

/** A trace of four points across three quarters of the plot, 100 per sensitivity unit, on the middle of the plot. */
const newTrace = (data = [0, 100, -100, 200], color = new PlotColor(0, 0, 0, 1)) => {
    const trace = new WebGlPlotTrace({} as BiosignalPlot, color, 4, 100, 250, 1, 1, 1, 0, 0.5)
    trace.setData(new Float32Array(data))
    return trace
}

/** The y values of a stroke's path. */
const ys = (stroke: Stroke) => stroke.path.map(point => point[2])

let recorder: ReturnType<typeof recordingContext>

/** A plot in a container 200 by 100 CSS pixels, ten sensitivity units high. */
const newPlot = () => {
    const plot = new CanvasPlot()
    plot.addTo(document.createElement('div'))
    plot.heightInSensRefUnits = 10
    return plot
}

beforeEach(() => {
    recorder = recordingContext()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => recorder.context as never)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
    vi.stubGlobal('devicePixelRatio', 1)
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe('a canvas plot drawing a trace', () => {
    it('strokes the points of a trace by its sensitivity, upwards for a positive value', () => {
        const plot = newPlot()
        plot.addChannel(newTrace())
        plot.update()
        expect(recorder.strokes).toHaveLength(1)
        // 100 is one sensitivity unit, a tenth of the 100 pixel height, above the middle at 50.
        expect(recorder.strokes[0].path).toEqual([
            ['move', 0, 50],
            ['line', 50, 40],
            ['line', 100, 60],
            ['line', 150, 30],
        ])
        expect(recorder.strokes[0].strokeStyle).toBe('rgba(0, 0, 0, 1)')
        expect(recorder.strokes[0].lineWidth).toBe(1)
        expect(recorder.strokes[0].lineJoin).toBe('round')
    })

    it('turns the trace over for a negative polarity', () => {
        const plot = newPlot()
        const trace = newTrace()
        trace.polarity = -1
        plot.addChannel(trace)
        plot.update()
        expect(ys(recorder.strokes[0])).toEqual([50, 60, 40, 70])
    })

    it('fills the band of a trace with a range, lower value at the bottom', () => {
        const plot = newPlot()
        const trace = newTrace([50, 100, 75, 50])
        trace.range = { bottom: 0.2, top: 0.4, values: [50, 100] }
        plot.addChannel(trace)
        plot.update()
        const drawn = ys(recorder.strokes[0])
        expect(drawn[0]).toBeCloseTo(80, 4)
        expect(drawn[1]).toBeCloseTo(60, 4)
        expect(drawn[2]).toBeCloseTo(70, 4)
    })

    it('strokes each colour segment by itself, from the vertex the stroke before it ended on', () => {
        const plot = newPlot()
        const trace = newTrace()
        trace.colorSegments = [{ color: new PlotColor(1, 0, 0, 1), end: 2, start: 1 }]
        plot.addChannel(trace)
        plot.update()
        expect(recorder.strokes.map(stroke => stroke.strokeStyle)).toEqual([
            'rgba(0, 0, 0, 1)',
            'rgba(255, 0, 0, 1)',
            'rgba(0, 0, 0, 1)',
        ])
        expect(recorder.strokes.map(stroke => stroke.path.map(point => point[1]))).toEqual([
            [0, 50],
            [50, 100],
            [100, 150],
        ])
        expect(recorder.strokes[1].path[0][0]).toBe('move')
    })

    it('strokes only the draw span of a trace', () => {
        const plot = newPlot()
        const trace = newTrace()
        trace.drawSpan = [1, 3]
        plot.addChannel(trace)
        plot.update()
        expect(recorder.strokes[0].path).toEqual([['move', 50, 40], ['line', 100, 60]])
    })

    it('draws a trace with an opacity below one first, at that opacity', () => {
        const plot = newPlot()
        const variant = newTrace([0, 0, 0, 0], new PlotColor(0, 0, 1, 1))
        variant.opacity = 0.4
        plot.addChannel(newTrace())
        plot.addChannel(variant)
        plot.update()
        expect(recorder.strokes.map(stroke => stroke.strokeStyle)).toEqual([
            'rgba(0, 0, 255, 0.4)',
            'rgba(0, 0, 0, 1)',
        ])
    })

    it('clears what it drew before on every update', () => {
        const plot = newPlot()
        plot.addChannel(newTrace())
        plot.update()
        plot.update()
        expect(recorder.cleared.slice(-2)).toEqual([[0, 0, 200, 100], [0, 0, 200, 100]])
        expect(recorder.strokes).toHaveLength(2)
    })

    it('draws no trace once all are cleared', () => {
        const plot = newPlot()
        plot.addChannel(newTrace())
        plot.clearAll()
        plot.update()
        expect(plot.traces).toEqual([])
        expect(recorder.strokes).toEqual([])
    })
})

describe('a canvas plot on a dense display', () => {
    beforeEach(() => {
        vi.stubGlobal('devicePixelRatio', 2)
    })

    it('holds two pixels for each CSS pixel and keeps the height in sensitivity units', () => {
        const plot = newPlot()
        const canvas = (plot as unknown as { _canvas: HTMLCanvasElement })._canvas
        expect([canvas.width, canvas.height]).toEqual([400, 200])
        expect(plot.heightInSensRefUnits).toBe(10)
        expect(plot.pxPerSensRefUnit).toBe(10)
    })

    it('strokes the same shape over twice the pixels, with the width of the trace doubled', () => {
        const plot = newPlot()
        const trace = newTrace()
        trace.width = 1.5
        plot.addChannel(trace)
        plot.update()
        expect(recorder.strokes[0].path).toEqual([
            ['move', 0, 100],
            ['line', 100, 80],
            ['line', 200, 120],
            ['line', 300, 60],
        ])
        expect(recorder.strokes[0].lineWidth).toBe(3)
    })
})

describe('a canvas plot told to redraw', () => {
    it('draws its traces again when its viewport or its width is reset', () => {
        const plot = newPlot()
        plot.addChannel(newTrace())
        plot.resetViewport()
        plot.resetWidth()
        expect(recorder.strokes).toHaveLength(2)
    })

    it('takes a new canvas in the same container when recreated, and draws its traces on it', () => {
        const plot = new CanvasPlot()
        const container = document.createElement('div')
        plot.addTo(container)
        plot.heightInSensRefUnits = 10
        plot.addChannel(newTrace())
        const first = container.children[0]
        plot.recreate({ antialias: true })
        expect(container.children).toHaveLength(1)
        expect(container.children[0]).not.toBe(first)
        expect(plot.configParams?.antialias).toBe(true)
        expect(plot.traces).toHaveLength(1)
        expect(recorder.strokes).toHaveLength(1)
    })
})

describe('a browser that gives no 2D context', () => {
    it('constructs a plot that reports and does not throw', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
        const plot = new CanvasPlot()
        expect(() => {
            plot.addTo(document.createElement('div'))
            plot.addChannel(newTrace())
            plot.update()
            plot.resetViewport()
            plot.recreate({})
            plot.clearAll()
        }).not.toThrow()
        expect(plot.traces).toEqual([])
    })
})
