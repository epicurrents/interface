/**
 * WebGL plot for high-density and quicly refreshing signals.
 * This concept is inspired by:
 * - WebGL-Plot (MIT) by Danial Chitnis (https://github.com/danchitnis/webgl-plot)
 * @package    epicurrents/interface
 * @copyright  2021 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalPlot,
    BiosignalTrace,
    BiosignalTraceColorSegment,
    BiosignalTraceRange,
    WebGlCompatibleColor,
    WebGlPlotConfig,
} from '#types/plot'
import { Log } from 'scoped-event-log'
import PlotColor from './PlotColor'

const SCOPE = "WebGlPlot"

/** Default config should include the parameters needed by canvas.getContext(). */
const defaultConfig = {
    antialias: false,
    desynchronized: false,
    powerPerformance: 'high-performance',
    preserveDrawingBuffer: false,
    transparent: true,
} as WebGlPlotConfig

export default class WebGlPlot implements BiosignalPlot {
    /** Whether the browser gave a WebGL context when one was last tried, or `null` before the first try. */
    protected static _available: boolean | null = null

    /**
     * Whether the browser gives out a WebGL context. A browser can refuse one for the rest of a session, so the answer
     * of the first try, made on a canvas of its own, is kept.
     */
    static isAvailable () {
        if (WebGlPlot._available === null) {
            let context: WebGLRenderingContext | null = null
            try {
                context = document.createElement('canvas').getContext('webgl')
            } catch {
                context = null
            }
            WebGlPlot._available = context !== null
            // Browsers cap the live contexts of a page; give this one back at once.
            context?.getExtension('WEBGL_lose_context')?.loseContext()
        }
        return WebGlPlot._available
    }

    /**
     * The vertical scale and offset, in clip space, that draw a range-mode trace: the lower value of `range` at the
     * bottom of its band and the upper at the top, so a channel read against a fixed scale (SpO2 between 50 and 100 %)
     * or one not centred on its isoelectric line (an ECG) fills its band. Polarity does not apply; the range names its
     * bottom and top.
     * @param range - The band and the values that span it.
     * @returns `[scale, offset]` such that a value `v` is drawn at `scale*v + offset`.
     */
    static rangeTransform (range: BiosignalTraceRange): [number, number] {
        const [low, high] = range.values
        // Clip space runs from -1 at the bottom to 1 at the top.
        const scale = 2*(range.top - range.bottom)/(high - low)
        return [scale, (2*range.bottom - 1) - scale*low]
    }

    protected _background: WebGlCompatibleColor
    protected _canvas: HTMLCanvasElement
    protected _context: WebGLRenderingContext | null = null

    /**
     * Take a new canvas and context in place of a lost one, with the same container, configuration and traces, and
     * draw the traces again. Chrome keeps a limited number of live WebGL contexts per renderer process and drops the
     * oldest for every one over, which is this plot's once a page framed beside it creates enough of its own, and it
     * never gives a context dropped that way back. Left alone, the plot stays blank and Chrome marks the canvas dead
     * the next time it is drawn on.
     */
    protected _handleContextLost = (event: Event) => {
        event.preventDefault()
        Log.warn(
            `The plot lost its WebGL context, most likely to the contexts of another page; taking a new one.`,
            SCOPE
        )
        const container = this._canvas.parentElement as HTMLDivElement | null
        const traces = this._traces
        this._createContext(this._params ?? undefined)
        this._traces = []
        if (container) {
            this.addTo(container)
        }
        for (const trace of traces) {
            this.addChannel(trace)
        }
        this._updateLines()
    }

    protected _params: WebGlPlotConfig | null = null
    protected _program: WebGLProgram | null = null
    /**
     * Amount of vertical pixels per signal sensitivity reference unit.
     * @remarks
     * For absolutely scaled values, we also need to save this as an absolute value,
     * in case the plot height changes.
     */
    protected _pxPerSensRefUnit = 0
    protected _traces = [] as BiosignalTrace[]
    protected _width: number | string = 0

    constructor (config?: WebGlPlotConfig) {
        // Save background color.
        this._background = config?.background || new PlotColor(1, 1, 1, 1)
        // Create a canvas in the container.
        this._canvas = document.createElement('canvas')
        // Save screen width to determine maximum possible data required for fullscreen plot.
        // This may also reveal, if the user has dragged the window from one screen to another
        // (but only if the screens have different pixel dimensions).
        Log.debug(`New WebGL plot initiated.`, SCOPE)
        this._createContext(config)
    }

    get configParams () {
        return this._params
    }
    get heightInSensRefUnits () {
        return this._canvas.height/this._pxPerSensRefUnit
    }
    set heightInSensRefUnits (value: number) {
        if (value <= 0) {
            Log.error(
                `Plot height in sensitivity reference units must be greater than zero, ${value} was given.`,
                SCOPE)
            return
        }
        this._pxPerSensRefUnit = this._canvas.height/value
    }
    get pxPerSensRefUnit () {
        return this._pxPerSensRefUnit
    }
    set pxPerSensRefUnit (value: number) {
        if (value <= 0) {
            Log.error(
                `Pixels per sensitivity reference unit must be greater than zero, ${value} was given.`,
                SCOPE)
            return
        }
        this._pxPerSensRefUnit = value
    }
    get traces () {
        return this._traces
    }
    get width () {
        return this._canvas.offsetWidth
    }
    protected get widthToStyle () {
        return typeof this._width === 'number' ? `${this._width}px` : this._width
    }

    /**
     * Take a WebGL context on the plot's canvas and set the line program up on it. Where the browser gives none, the
     * plot is left without a context and a program, and every drawing method reports that and returns.
     */
    protected _createContext (config?: WebGlPlotConfig) {
        // Destroy possible pre-existing context.
        if (this._context) {
            this._context = null
            this._canvas.removeEventListener('webglcontextlost', this._handleContextLost)
            this._canvas.parentElement?.removeChild(this._canvas)
            this._canvas = document.createElement('canvas')
        }
        this._canvas.addEventListener('webglcontextlost', this._handleContextLost)
        // Config override.
        config = Object.assign({}, defaultConfig, config)
        // Save configuration parameters.
        this._params = { ...config }
        // Create a new WebGL context.
        this._program = null
        try {
            this._context = this._canvas.getContext('webgl', config) as WebGLRenderingContext | null
        } catch {
            this._context = null
        }
        if (!this._context) {
            WebGlPlot._available = false
            Log.error(`The browser gave no WebGL context; the plot cannot draw.`, SCOPE)
            return
        }
        WebGlPlot._available = true
        Log.debug(`New WebGL context created.`, SCOPE)
        // Initialize the canvas.
        this._context.clear(this._context.COLOR_BUFFER_BIT)
        // We will be using a line drawing program.
        this._initProgram()
        // TODO: Default blending makes black traces lighter.
        //       Check if there is a mode similar to CSS multiply or darken
        this._context.enable(this._context.BLEND)
        this._context.blendFunc(this._context.SRC_COLOR, this._context.DST_COLOR)
    }

    /**
     * Draw a single trace as a sequence of colour segments.
     *
     * Each segment is one `LINE_STRIP` span in its own colour; vertex ranges
     * between segments (and before the first / after the last) fall back to the
     * trace's base colour. Consecutive spans share their boundary vertex so the
     * rendered line stays continuous across colour changes.
     * @param applyColor - Sets the fragment colour uniform, honouring trace opacity.
     */
    protected _drawSegmentedLine (
        gl: WebGLRenderingContext,
        line: BiosignalTrace,
        segments: BiosignalTraceColorSegment[],
        applyColor: (color: WebGlCompatibleColor) => void,
    ) {
        const last = line.pointCount - 1
        if (last < 1) {
            return
        }
        const drawSpan = (from: number, to: number, color: WebGlCompatibleColor) => {
            // A LINE_STRIP of a single vertex renders nothing; skip empty spans.
            if (to <= from) {
                return
            }
            applyColor(color)
            gl.drawArrays(gl.LINE_STRIP, from, to - from + 1)
        }
        let cursor = 0
        for (const segment of segments) {
            const start = Math.max(cursor, Math.min(last, Math.round(segment.start)))
            const end = Math.max(start, Math.min(last, Math.round(segment.end)))
            // Base-coloured gap before this segment.
            drawSpan(cursor, start, line.color)
            drawSpan(start, end, segment.color)
            cursor = Math.max(cursor, end)
        }
        // Base-coloured remainder after the last segment.
        drawSpan(cursor, last, line.color)
    }

    /**
     * Initialize the line drawing program.
     * @returns void
     */
    protected _initProgram () {
        if (!this._context) {
            Log.error("Could not create program, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        const vertexCode = `
            attribute vec2 coordinates;
            uniform mat2 uScale;
            uniform vec2 uOffset;
            void main (void) {
                float x = coordinates.x;
                float y = coordinates.y;
                vec2 line = vec2(x, y);
                gl_Position = vec4(uScale*line + uOffset, 0.0, 1.0);
            }`
        const fragmentCode = `
            precision mediump float;
            uniform highp vec4 uColor;
            void main(void) {
                gl_FragColor =  uColor;
            }`
        // Create a shader for the plot.
        const vShader = this._context.createShader(this._context.VERTEX_SHADER) as WebGLShader
        this._context.shaderSource(vShader, vertexCode)
        this._context.compileShader(vShader)
        const fShader = this._context.createShader(this._context.FRAGMENT_SHADER) as WebGLShader
        this._context.shaderSource(fShader, fragmentCode)
        this._context.compileShader(fShader)
        // Create the program and attach shaders.
        this._program = this._context.createProgram() as WebGLProgram
        this._context.attachShader(this._program, vShader)
        this._context.attachShader(this._program, fShader)
        this._context.linkProgram(this._program)
        this._context.useProgram(this._program)
    }

    protected _updateLines () {
        if (!this._context) {
            Log.error("Could not update traces, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        if (!this._program) {
            Log.error("Could not update traces, the WebGL program was not initialized!", SCOPE)
            return
        }
        this._updateViewport()
        const gl = this._context
        // Draw background traces (opacity < 1) before foreground traces so they appear behind.
        const sorted = [
            ...this._traces.filter(t => t.render && (t.opacity ?? 1) < 1),
            ...this._traces.filter(t => t.render && (t.opacity ?? 1) >= 1),
        ]
        for (const line of sorted) {
            // Set up matrix.
            const uScale = gl.getUniformLocation(this._program, 'uScale')
            const uOffset = gl.getUniformLocation(this._program, 'uOffset')
            // WebGL native canvas scale is from -1 to 1 = 2.
            const [yScale, yOffset] = line.range
                                    ? WebGlPlot.rangeTransform(line.range)
                                    : [
                                        2*10**line.scale/(this.heightInSensRefUnits*line.sensitivity)*line.polarity,
                                        line.offset*2 - 1,
                                    ]
            gl.uniformMatrix2fv(
                uScale,
                false,
                [1,0, 0,yScale]
            )
            gl.uniform2fv(
                uOffset,
                new Float32Array([0, yOffset])
            )
            // Set up the blend mode once for the whole trace.
            // Background traces use standard alpha blending so opacity is honoured;
            // foreground traces use multiplicative blending (existing behaviour).
            const opacity = line.opacity ?? 1
            if (opacity < 1) {
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
            } else {
                gl.blendFunc(gl.SRC_COLOR, gl.DST_COLOR)
            }
            const uColor = gl.getUniformLocation(this._program, "uColor")
            const applyColor = (color: WebGlCompatibleColor) => {
                if (opacity < 1) {
                    gl.uniform4fv(uColor, [color.r, color.g, color.b, opacity])
                } else {
                    gl.uniform4fv(uColor, color.array)
                }
            }
            // Upload the trace coordinates once; colour segments only change the draw calls.
            gl.bufferData(gl.ARRAY_BUFFER, line.xy, gl.STREAM_DRAW)
            const segments = line.colorSegments
            if (!segments?.length) {
                const first = line.drawSpan ? Math.max(0, line.drawSpan[0]) : 0
                const end = line.drawSpan ? Math.min(line.pointCount, line.drawSpan[1]) : line.pointCount
                // A single vertex is no line, and a LINE_STRIP of one renders nothing anyway.
                if (end - first >= 2) {
                    applyColor(line.color)
                    gl.drawArrays(gl.LINE_STRIP, first, end - first)
                }
            } else {
                this._drawSegmentedLine(gl, line, segments, applyColor)
            }
        }
    }

    protected _updateViewport () {
        this._canvas.width = this._canvas.offsetWidth
        this._canvas.height = this._canvas.offsetHeight
        this.setViewport(0, 0, this._canvas.offsetWidth, this._canvas.offsetHeight)
    }

    addChannel (trace: BiosignalTrace) {
        if (!this._context) {
            Log.error("Could not add a channel, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        if (!this._program) {
            Log.error("Could not add a channel, the WebGL program was not initialized!", SCOPE)
            return
        }
        // Initialize the trace buffer.
        trace.buffer = this._context.createBuffer() as WebGLBuffer
        this._context.bindBuffer(this._context.ARRAY_BUFFER, trace.buffer)
        this._context.bufferData(this._context.ARRAY_BUFFER, trace.xy, this._context.STREAM_DRAW)
        trace.coordinates = this._context.getAttribLocation(this._program, 'coordinates')
        this._context.vertexAttribPointer(trace.coordinates, 2, this._context.FLOAT, false, 0, 0)
        this._context.enableVertexAttribArray(trace.coordinates)
        this._traces.push(trace)
    }

    addTo (container: HTMLDivElement) {
        // Make sure the plot does not extend beyond the container.
        container.style.position = 'relative'
        container.style.overflow = 'hidden'
        // Remove possible child elements of the container.
        while (container.lastChild) {
            container.removeChild(container.lastChild)
        }
        container.appendChild(this._canvas)
        // Use container width if none is set.
        if (!this._width) {
            this._width = container.offsetWidth
        }
        this._canvas.style.position = 'absolute'
        this._canvas.style.top = '0'
        this._canvas.style.left = '0'
        this._canvas.style.height = '100%'
        // Use constant width to avoid the need to recreate lines when window is resized horizontally.
        this._canvas.style.width = this.widthToStyle
        this._canvas.style.pointerEvents = 'none'
        this._updateViewport()
    }

    clearAll () {
        this._traces = []
        this.clearCanvas()
    }

    clearCanvas () {
        if (!this._context) {
            Log.error("Could not clear the plot, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        this._context.clear(this._context.COLOR_BUFFER_BIT)
    }

    recreate (config: WebGlPlotConfig) {
        this._createContext(config)
    }

    resetViewport () {
        this._updateViewport()
    }

    resetWidth (width?: number | string) {
        // Right now this is just the parent elemnt width, but there will probably
        // be need for more sophisticated calculations down the road.
        this._width = width || this._canvas.parentElement?.offsetWidth || 0
        this._canvas.style.width = this.widthToStyle
        this._updateViewport()
    }

    setViewport (x: number, y: number, width: number, height: number) {
        if (!this._context) {
            Log.error("Could not update viewport, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        this._context.viewport(x, y, width, height)
    }

    update () {
        if (!this._context) {
            Log.error("Could not update plot, the WebGL canvas was not initialized!", SCOPE)
            return
        }
        if (this._context.isContextLost()) {
            // A new context is being taken; drawing on the lost one does nothing.
            return
        }
        if (!this._program) {
            Log.error("Could not update plot, the WebGL program was not initialized!", SCOPE)
            return
        }
        this._updateLines()
    }
}
