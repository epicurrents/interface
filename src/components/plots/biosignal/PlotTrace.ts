/**
 * A trace line on a biosignal plot.
 * @package    epicurrents/interface
 * @copyright  2021 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalPlot,
    BiosignalPlotColor,
    BiosignalTrace,
    BiosignalTraceColorSegment,
    BiosignalTraceRange,
} from '#types/plot'
import { Log } from 'scoped-event-log'

const SCOPE = 'PlotTrace'

export default class PlotTrace implements BiosignalTrace {
    protected _buffer: WebGLBuffer | undefined = undefined
    protected _color: BiosignalPlotColor
    protected _colorSegments: BiosignalTraceColorSegment[] | null = null
    /**
     * Pixel columns the line is reduced to, each drawn as the lowest and the highest of the datapoints that fall on
     * it. Zero draws every datapoint as a vertex.
     */
    protected _columns = 0
    protected _coordinates = 0
    protected _downsampleFactor = 0
    protected _drawSpan: [number, number] | null = null
    protected _offset: number
    protected _opacity: number | undefined = undefined
    protected _parent: BiosignalPlot
    protected _pointCount = 0
    protected _polarity: 1 | -1
    protected _range: BiosignalTraceRange | null = null
    protected _render = true
    /** The datapoints given to a reduced trace, which its vertices no longer hold. Null on an unreduced trace. */
    protected _samples: Float32Array | null = null
    protected _samplesPerPx: number
    protected _samplingRate: number
    protected _scale = 0
    protected _sensitivity: number
    /** Number of datapoints, as a fraction where the view cuts one, that span the plot width. */
    protected _span = 0
    protected _viewRange = 0
    protected _width = 1
    protected _xyPairs: Float32Array = new Float32Array()

    /**
     * @param length - Number of datapoints the trace has room for.
     * @param viewRange - Duration in seconds that the plot width spans. When given (and the sampling rate is known), datapoints are positioned by their time within the view; otherwise they are spread evenly over `length`.
     * @param columns - Pixel columns to reduce the line to: two vertices per column, the lowest and the highest of its datapoints in the order they occur. Zero, or a trace with no more than two datapoints per column, draws every datapoint.
     */
    constructor (
        parent: BiosignalPlot,
        color: BiosignalPlotColor,
        length: number,
        sensitivity: number,
        samplingRate: number,
        samplesPerPx: number,
        downsampleFactor: number,
        polarity: 1 | -1,
        scale: number,
        offset: number,
        viewRange = 0,
        columns = 0,
    ) {
        this._color = color
        this._downsampleFactor = downsampleFactor
        this._offset = offset
        this._parent = parent
        this._polarity = polarity
        this._samplesPerPx = samplesPerPx
        this._samplingRate = samplingRate
        this._sensitivity = sensitivity
        this._scale = scale
        this._viewRange = viewRange
        const capacity = Math.floor(Math.max(0, length))
        this._span = viewRange > 0 && samplingRate > 0 ? viewRange*samplingRate/Math.max(1, downsampleFactor) : capacity
        if (columns >= 1 && this._span > 2*Math.floor(columns)) {
            this._columns = Math.floor(columns)
            this._samples = new Float32Array(capacity)
        }
        this._xyPairs = new Float32Array(2*(this._columns ? 2*this._columns : capacity))
        this.initData()
    }

    get buffer () {
        return this._buffer
    }
    set buffer (buffer: WebGLBuffer | undefined) {
        this._buffer = buffer
    }
    get color () {
        return this._color
    }
    get colorSegments () {
        return this._colorSegments
    }
    set colorSegments (value: BiosignalTraceColorSegment[] | null) {
        // Keep the segments sorted by start index so the renderer can walk them
        // left-to-right without re-sorting on every frame. Copy first so the
        // caller's array is not mutated.
        this._colorSegments = value?.length ? [...value].sort((a, b) => a.start - b.start) : null
    }
    get coordinates () {
        return this._coordinates
    }
    set coordinates (coords: number) {
        this._coordinates = coords
    }
    get drawSpan () {
        return this._drawSpan
    }
    set drawSpan (value: [number, number] | null) {
        this._drawSpan = value
    }
    get length () {
        return this._xyPairs.length/2
    }
    get offset () {
        return this._offset
    }
    get opacity () {
        return this._opacity
    }
    set opacity (value: number | undefined) {
        this._opacity = value
    }

    get pointCount () {
        return this._pointCount
    }

    get pointsPerSecond () {
        const perDatapoint = this._columns ? 2*this._columns/this._span : 1
        return perDatapoint*this._samplingRate/Math.max(1, this._downsampleFactor)
    }

    get polarity () {
        return this._polarity
    }
    set polarity (value: 1 | -1) {
        this._polarity = value
    }
    get range () {
        return this._range
    }
    set range (value: BiosignalTraceRange | null) {
        this._range = value
    }
    get render () {
        return this._render
    }
    get samplingRate () {
        return this._samplingRate
    }

    get scale () {
        return this._scale
    }
    set scale (value: number) {
        this._scale = value
    }

    get sensitivity () {
        return this._sensitivity
    }
    set sensitivity (value: number) {
        this._sensitivity = value
    }
    get width () {
        return this._width
    }
    set width (value: number) {
        this._width = value
    }
    get xy () {
        return this._xyPairs
    }

    /**
     * Keep `data` and write its line as the lowest and the highest value on each pixel column, in the order the two
     * occur, so a peak narrower than a pixel is still drawn. A value that is not a number counts only on a column
     * holding nothing else, which keeps a gap in the signal a gap in the line.
     * @param data - Datapoints from the left edge of the plot, of which every `_downsampleFactor`th is read.
     * @returns The number of vertices written.
     */
    protected _reduce (data: Float32Array) {
        const samples = this._samples!
        const step = Math.max(1, this._downsampleFactor)
        const count = Math.floor(Math.min(data.length/step, samples.length))
        const perDatapoint = this._columns/this._span
        const xy = this._xyPairs
        let column = -1
        let low = 0
        let lowAt = 0
        let high = 0
        let highAt = 0
        const write = () => {
            if (column >= 0) {
                xy[column*4 + 1] = lowAt <= highAt ? low : high
                xy[column*4 + 3] = lowAt <= highAt ? high : low
            }
        }
        for (let i=0; i<count; i++) {
            const value = data[i*step]
            samples[i] = value
            const at = Math.floor(i*perDatapoint)
            if (at !== column) {
                if (at >= this._columns) {
                    // Past the right edge of the plot. The datapoint is kept and not drawn.
                    continue
                }
                write()
                column = at
                low = high = value
                lowAt = highAt = i
                continue
            }
            if (value < low || low !== low) {
                low = value
                lowAt = i
            }
            if (value > high || high !== high) {
                high = value
                highAt = i
            }
        }
        write()
        samples.fill(0, count)
        const written = 2*(column + 1)
        // Vertices past the data are not drawn; zeroed so that an earlier frame cannot surface.
        for (let j=written; j<this.length; j++) {
            xy[j*2 + 1] = 0
        }
        return written
    }

    getData () {
        if (this._samples) {
            return this._samples.slice()
        }
        return this._xyPairs.filter((_value: number, index: number) => (index%2))
    }

    initData (length = this.length, step: number = 1) {
        if (this._columns) {
            // The two vertices of a column sit at its quarter points, so the vertices are evenly spaced over the
            // width and an index is a time, as on an unreduced trace.
            for (let i=0; i<this.length; i++) {
                this._xyPairs[i*2] = (i + 0.5)/this._columns - 1
                this._xyPairs[i*2 + 1] = 0
            }
            this._samples?.fill(0)
            this._pointCount = this.length
            return
        }
        // WebGL canvas clip space dimensions are always -1 to 1.
        // Position each datapoint by the TIME it represents: its offset from the view start as a
        // fraction of the view duration. Normalising over the datapoint count instead is only
        // equivalent when the points exactly span the view, and the residual is one sample period
        // — negligible at high sampling rates but a large share of the width at low ones (a 1 Hz
        // channel over a 10 s view would stretch its 10 points across the whole width).
        // Without a known view duration, fall back to spreading the points evenly.
        const clipSpaceStep = (this._viewRange > 0 && this._samplingRate > 0)
                              ? 2*(this._downsampleFactor/this._samplingRate)/this._viewRange
                              : 2/length
        // Initialize the array with the given step, i.e. set x-values to be `step` apart.
        // Points past the view edge keep their true (out of range) x and are clipped by WebGL.
        for (let i=0; i<length; i++) {
            this._xyPairs[i*2] = (i*step)*clipSpaceStep - 1
            this._xyPairs[i*2 + 1] = 0
        }
        this._pointCount = length
    }

    setData (data: Float32Array | number, downsampleFactor = this._downsampleFactor) {
        if (typeof data === 'number') {
            // Set all datapoints to same value.
            for (let i=0; i<this.length; i++) {
                this._xyPairs[i*2 + 1] = data
            }
            this._samples?.fill(data)
            this._pointCount = this.length
            return
        }
        if (this._samples) {
            this._pointCount = this._reduce(data)
            return
        }
        const dataLoop = Math.floor(Math.min(data.length/downsampleFactor, this.length))
        for (let i=0; i<dataLoop; i++) {
            this._xyPairs[i*2 + 1] = data[i*downsampleFactor]
        }
        // Points beyond the available data are not drawn (see `pointCount`); zero them so a
        // previous frame's values cannot surface if a consumer ignores the count.
        for (let j=dataLoop; j<this.length; j++) {
            this._xyPairs[j*2 + 1] = 0
        }
        this._pointCount = dataLoop
    }

    setSensitivity (value: number) {
        if (value <= 0) {
            Log.error(`Sensitivity must be greater than zero, ${value} was given.`, SCOPE)
            return
        }
        this._sensitivity = value
    }
}
