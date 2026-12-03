/**
 * Signal plot on a 2D canvas context, for a browser that gives no WebGL context and for lines wider than a pixel.
 * It strokes every vertex on the processor, so it is slower than the WebGL plot on a dense page.
 * @package    epicurrents/interface
 * @copyright  2022 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalPlot,
    BiosignalPlotConfig,
    BiosignalTrace,
    WebGlCompatibleColor,
} from '#types/plot'
import { traceDrawSpans, traceVerticalTransform } from '#util/trace-geometry'
import { Log } from 'scoped-event-log'

const SCOPE = "CanvasPlot"

/**
 * Of these a 2D context takes only `desynchronized`. It smooths every stroke, so `antialias` is kept in the
 * configuration and changes nothing.
 */
const defaultConfig = {
    antialias: false,
    desynchronized: false,
} as BiosignalPlotConfig

/** `color` as a CSS colour. An opacity below one takes the place of the colour's own alpha. */
const cssColor = (color: WebGlCompatibleColor, opacity: number) => {
    const channels = [color.r, color.g, color.b].map(value => Math.round(value*255))
    return `rgba(${channels.join(', ')}, ${opacity < 1 ? opacity : color.a})`
}

export default class CanvasPlot implements BiosignalPlot {
    protected _canvas: HTMLCanvasElement
    protected _context: CanvasRenderingContext2D | null = null
    protected _params: BiosignalPlotConfig | null = null
    /**
     * Backing store pixels per CSS pixel. The canvas holds this many pixels for each one it covers on the page, so a
     * line is sharp on a dense display; every length given in CSS pixels is multiplied by it when drawn.
     */
    protected _pixelRatio = 1
    /**
     * Amount of vertical CSS pixels per signal sensitivity reference unit.
     * @remarks
     * For absolutely scaled values, we also need to save this as
     * an absolute value, in case the plot height changes.
     */
    protected _pxPerSensRefUnit = 0
    protected _traces = [] as BiosignalTrace[]
    protected _width: number | string = 0

    constructor (config?: BiosignalPlotConfig) {
        // Create a canvas in the container
        this._canvas = document.createElement('canvas')
        this._createContext(config)
    }

    get configParams () {
        return this._params
    }
    get heightInSensRefUnits () {
        return this._canvas.height/this._pixelRatio/this._pxPerSensRefUnit
    }
    set heightInSensRefUnits (value: number) {
        if (value <= 0) {
            Log.error(
                `Plot height in sensitivity reference units must be greater than zero, ${value} was given.`,
                SCOPE)
            return
        }
        this._pxPerSensRefUnit = this._canvas.height/this._pixelRatio/value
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
     * Take a 2D context on the plot's canvas, on a new canvas where the plot already drew on one, since a canvas
     * keeps the attributes of its first context. Where the browser gives none, the plot is left without a context and
     * every drawing method reports that and returns.
     */
    protected _createContext (config?: BiosignalPlotConfig) {
        // Destroy possible pre-existing context.
        if (this._context) {
            this._context = null
            this._canvas.parentElement?.removeChild(this._canvas)
            this._canvas = document.createElement('canvas')
        }
        // Config override.
        config = Object.assign({}, defaultConfig, config)
        // Save configuration parameters.
        this._params = { ...config }
        try {
            this._context = this._canvas.getContext('2d', { alpha: true, desynchronized: config.desynchronized })
        } catch {
            this._context = null
        }
        if (!this._context) {
            Log.error(`The browser gave no 2D canvas context; the plot cannot draw.`, SCOPE)
            return
        }
        Log.debug(`New 2D canvas context created.`, SCOPE)
    }

    /**
     * Clear the canvas and stroke every trace that is rendered, the ones with an opacity below one first so that they
     * lie behind the rest.
     */
    protected _updateLines () {
        if (!this._context) {
            Log.error("Could not update traces, the canvas was not initialized!", SCOPE)
            return
        }
        this._updateViewport()
        const context = this._context
        const { height, width } = this._canvas
        context.clearRect(0, 0, width, height)
        if (!width || !height) {
            return
        }
        // A mitred corner of a wide line reaches far past a sharp peak of the signal.
        context.lineJoin = 'round'
        const sorted = [
            ...this._traces.filter(t => t.render && (t.opacity ?? 1) < 1),
            ...this._traces.filter(t => t.render && (t.opacity ?? 1) >= 1),
        ]
        for (const line of sorted) {
            const [yScale, yOffset] = traceVerticalTransform(line, this.heightInSensRefUnits)
            const opacity = line.opacity ?? 1
            const xy = line.xy
            context.lineWidth = (line.width ?? 1)*this._pixelRatio
            for (const span of traceDrawSpans(line)) {
                context.strokeStyle = cssColor(span.color, opacity)
                context.beginPath()
                for (let i = span.first; i < span.first + span.count; i++) {
                    // Clip space runs from -1 to 1, left to right and bottom to top; canvas rows run downwards.
                    const x = (xy[2*i] + 1)/2*width
                    const y = (1 - (yScale*xy[2*i + 1] + yOffset))/2*height
                    if (i === span.first) {
                        context.moveTo(x, y)
                    } else {
                        context.lineTo(x, y)
                    }
                }
                context.stroke()
            }
        }
    }

    /**
     * Size the backing store to the space the canvas takes on the page, in device pixels. Giving a canvas a size
     * erases it, so one that already has the right size is left alone.
     */
    protected _updateViewport () {
        this._pixelRatio = window.devicePixelRatio || 1
        const width = Math.round(this._canvas.offsetWidth*this._pixelRatio)
        const height = Math.round(this._canvas.offsetHeight*this._pixelRatio)
        if (this._canvas.width !== width) {
            this._canvas.width = width
        }
        if (this._canvas.height !== height) {
            this._canvas.height = height
        }
    }

    addChannel (trace: BiosignalTrace) {
        if (!this._context) {
            Log.error("Could not add a channel, the canvas was not initialized!", SCOPE)
            return
        }
        this._traces.push(trace)
    }

    addTo (container: HTMLDivElement) {
        // Make sure the plot does not extend beyond the container
        container.style.position = 'relative'
        container.style.overflow = 'hidden'
        // Remove possible child elements of the container
        while (container.lastChild) {
            container.removeChild(container.lastChild)
        }
        container.appendChild(this._canvas)
        // Use container width if none is set
        if (!this._width) {
            this._width = container.offsetWidth
        }
        this._canvas.style.position = 'absolute'
        this._canvas.style.top = '0'
        this._canvas.style.left = '0'
        this._canvas.style.height = '100%'
        // Use constant width to avoid the need to recreate lines when window
        // is resized horizontally.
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
            Log.error("Could not clear the plot, the canvas was not initialized!", SCOPE)
            return
        }
        this._context.clearRect(0, 0, this._canvas.width, this._canvas.height)
    }

    recreate (config: BiosignalPlotConfig) {
        const container = this._canvas.parentElement as HTMLDivElement | null
        this._createContext(config)
        if (container) {
            this.addTo(container)
        }
        if (this._context) {
            this._updateLines()
        }
    }

    resetViewport () {
        this._updateViewport()
        if (this._context) {
            this._updateLines()
        }
    }

    resetWidth (width?: number | string) {
        // Right now this is just the parent elemnt width, but there will probably
        // be need for more sophisticated calculations down the road.
        this._width = width || this._canvas.parentElement?.offsetWidth || 0
        this._canvas.style.width = this.widthToStyle
        this.resetViewport()
    }

    update () {
        if (!this._context) {
            Log.error("Could not update plot, the canvas was not initialized!", SCOPE)
            return
        }
        this._updateLines()
    }
}
