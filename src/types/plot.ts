/**
 * Plot and trace types.
 * @package    epicurrents/interface
 * @copyright  2021 Sampsa Lohi
 * @license    Apache-2.0
 */

import {
    BiosignalChannel,
    SettingsColor,
    SignalPart,
} from '@epicurrents/core/types'

export interface BiosignalPlot {
    /** The configuration the plot's drawing context was last created with. */
    readonly configParams: BiosignalPlotConfig | null
    /** Plot height in sensitivity reference units. Setting it sets `pxPerSensRefUnit` from the canvas height then. */
    heightInSensRefUnits: number
    /**
     * Pixels per signal sensitivity reference unit.
     *
     * For example, if signal sensitivity is measured in uV/cm, this value
     * tells how pixels there are in one centimeter on the screen. Alternatively,
     * if signal height is relative to plot height, this value tells how pixels
     * there are in one unit of reference (e.g. plot height or division height).
     */
    pxPerSensRefUnit: number
    /** List of traces assigned to this plot. */
    traces: BiosignalTrace[]
    /**
     * Represents the maximum possible component width on current screen.
     */
    width: number
    /**
     * Add a new channel to this plot.
     * @param trace - Trace to use for drawing the channel signal.
     */
    addChannel (trace: BiosignalTrace): void
    /**
     * Add the plot canvas to the given div element.
     * @param container - div element parent for the canvas
     */
    addTo (container: HTMLDivElement): void
     /**
     * Remove all traces from the plot.
     */
    clearAll (): void
    /**
     * Clear the canvas of any graphical elements.
     */
    clearCanvas (): void
    /**
     * Recreate the canvas context with new parameters.
     * @param config - New config (optional).
     */
    recreate (config: BiosignalPlotConfig): void
    /**
     * Reset the plot viewport after changing canvas dimensions.
     */
    resetViewport (): void
    /**
     * Reset component width to the given value or current parent element width (default).
     * @param width - New width for the component; number is assumed in pixels, string to include the unit.
     */
    resetWidth (width?: number | string): void
    /**
     * Update the plot to reflect altered trace data.
     */
    update (): void
}
/**
 * A color as a biosignal plot draws it, with each component a fraction between 0 and 1.
 */
export type BiosignalPlotColor = {
    /** Alpha fraction of the color. */
    a: number
    /** Color as an array of [r, g, b, a]. */
    array: [number, number, number, number]
    /** Blue fraction of the color. */
    b: number
    /** Green fraction of the color. */
    g: number
    /** Red fraction of the color. */
    r: number
}
/**
 * Configuration properties for biosignal plots.
 */
export type BiosignalPlotConfig = {
    /** Applied antialising to the plot traces? */
    antialias?: boolean
    /** Color of the plot background (defaults to white). */
    background?: BiosignalPlotColor
    /** Use low-latency, desynchronized rendering? */
    desynchronized?: boolean
    /**
     * Plot container height in sensitivity reference units.
     *
     * For example, if signal sensitivity is measured in uV/cm, this value should
     * tell the plot container height in centimeters. Alternatively, if signal
     * height is relative to plot height, this value should tell how many
     * vertical divisions there are on the plot.
     */
    heightInSensitivityReferenceUnits?: number
    /**
     * Pixels per signal sensitivity reference unit.
     *
     * For example, if signal sensitivity is measured in uV/cm, this value should
     * tell how pixels there are in one centimeter on the screen. Alternatively,
     * if signal height is relative to plot height, this value should be the
     * container height divided by amplitude divisions.
     */
    pxPerSensitivityReferenceUnit?: number
}
/**
 * The renderer of a biosignal plot: `webgl`, `canvas` (a 2D canvas context, slower, with lines of any width), or
 * `auto` for WebGL where the browser gives out a WebGL context and the canvas otherwise.
 */
export type BiosignalPlotRenderer = 'auto' | 'canvas' | 'webgl'
/**
 * Plot trace for biosignals.
 */
export type BiosignalTrace = {
    /** Buffer handle of the trace on a WebGL plot, which sets it when the trace is added. No other plot reads it. */
    buffer?: WebGLBuffer
    /** Trace base color, used for any vertex range not covered by a colour segment. */
    color: BiosignalPlotColor
    /**
     * Optional colour segments splitting the trace into differently coloured spans
     * (see {@link BiosignalTraceColorSegment}). Null or empty draws the trace as a
     * single line in `color`.
     */
    colorSegments: BiosignalTraceColorSegment[] | null
    /** TODO: What is this value supposed to be used for? */
    coordinates: number
    /**
     * Vertices to draw, as `[first, end)` with `end` exclusive, clamped to `pointCount`. Null draws every vertex up
     * to `pointCount`. A span that leaves fewer than two vertices draws nothing. Applies to a trace drawn in a single
     * colour; a trace with colour segments is drawn in full.
     */
    drawSpan: [number, number] | null
    /** Number of vertices allocated for the trace. */
    length: number
    /** Offset from the bottom of the trace (zero line). */
    offset: number
    /**
     * Number of leading datapoints that actually hold signal data (never more than `length`).
     * The renderer draws only these, so a trace holding fewer samples than it has room for ends
     * where its data ends instead of trailing a filler line.
     */
    pointCount: number
    /**
     * Opacity multiplier for this trace (range 0–1, default 1).
     * Traces with opacity < 1 are drawn first so they appear behind fully opaque traces.
     */
    opacity?: number
    /**
     * Vertices of the line per second of signal, by which a time is turned into a vertex index. Zero where the
     * sampling rate is not known.
     */
    pointsPerSecond: number
    /** Display polarity of this channel. Range mode ignores it, since the range names its bottom and top. */
    polarity: -1 | 1
    /**
     * Range mode: the values `values` span the band from `bottom` to `top` (fractions of the plot height from its
     * bottom), lower value at the bottom, in place of the sensitivity and scale. Null draws by sensitivity.
     */
    range: BiosignalTraceRange | null
    /** Should this line be rendered. */
    render: boolean
    /** Sampling rate of the signal. */
    samplingRate: number,
    /** Scale to apply (as an exponent of 10) to the signal amplitude. */
    scale: number
    /** Sensitivity of the individual line. */
    sensitivity: number
    /** Line width in CSS pixels (default 1). A WebGL plot draws every line one pixel wide, whatever this says. */
    width?: number
    /**
     * The line as interleaved x,y pairs. The x values run from -1 at the left edge of the plot to 1 at the right;
     * the y values are the signal data.
     */
    xy: Float32Array
    /**
     * Get the signal data set to this trace as Float32Array: the datapoints the trace was given, spanning the
     * plot width, whether or not its line is reduced to fewer vertices.
     */
    getData(): Float32Array
    /**
     * Initialize the trace data array with the given parameters.
     * @param length - Number of signal data points (default is preset data length).
     */
    initData (length?: number): void
    /**
     * Set the data for this trace.
     * @param data - Signa data to set; if single number, all datapoints will be set to given value.
     * @param downsampleFactor - Only apply every *N*th data point (default is initialized downsampleFactor). A trace reduced to pixel columns always uses the factor it was created with.
     */
    setData (data: Float32Array | number, downsampleFactor?: number): void
    /**
     * Set sensitivity to use when drawing the signal trace.
     * @param value - Sensitivity value (must be a positive and greater than zero).
     */
    setSensitivity (value: number): void
}
/**
 * A contiguous span of a trace drawn in a single colour.
 *
 * Segments are expressed as inclusive vertex-index ranges over the trace's own
 * coordinate array (index 0 is the left edge of the page, `length - 1` the
 * right edge). A trace carrying one or more segments is drawn as several
 * connected spans instead of a single line; any vertex range not covered by a
 * segment falls back to the trace's base `color`. Adjacent spans share their
 * boundary vertex so the line stays visually continuous.
 */
export type BiosignalTraceColorSegment = {
    /** Colour for this span. */
    color: BiosignalPlotColor
    /** Last vertex index of the span (inclusive). */
    end: number
    /** First vertex index of the span (inclusive). */
    start: number
}
/** A run of consecutive vertices of a trace drawn as one line in one colour. */
export type BiosignalTraceDrawSpan = {
    /** Colour of the run. */
    color: BiosignalPlotColor
    /** Number of vertices in the run. */
    count: number
    /** Index of the first vertex of the run. */
    first: number
}
/** The band a range-mode trace fills and the values that span it. */
export type BiosignalTraceRange = {
    /** Bottom of the band as a fraction of the plot height, from the plot bottom. */
    bottom: number
    /** Top of the band as a fraction of the plot height, from the plot bottom. */
    top: number
    /** The values at the bottom and the top of the band, in the unit of the trace data. */
    values: [number, number]
}
/**
 * Context for a set of signal highlights.
 */
export type HighlightContext = {
    /** Actual highlights in this context. */
    highlights: SignalHighlight[]
    /**
     * Optional per-class colour overrides.  When ``colorMode`` is ``'by-class'``,
     * the display colour for each highlight is resolved from
     * ``classColors[highlight.class]`` instead of ``highlight.color``.
     */
    classColors?: Record<string, SettingsColor>
    /**
     * ``'uniform'`` (default) — use ``highlight.color`` or ``plotDisplay.color`` for all
     * highlights in this context.
     * ``'by-class'`` — use ``classColors[highlight.class]`` when available, falling back to
     * ``plotDisplay.color``.
     */
    colorMode?: 'uniform' | 'by-class'
    /** Highlight properties for the navigation bar. */
    naviDisplay: {
        /**
         * Type of the display on the navigator. Apart from the `bg-color` option the
         * vertical (y) position of the graph is determined by the result of the
         * reference equation.
         * * `bg-color`: Apply a color gradient to the navigator background.
         * * `bar`: A vertical bar.
         * * `curve`: A curve with a colored area under it.
         * * `line`: A simple line.
         */
        type: 'bg-color' | 'bar' | 'curve' | 'line'
        /**
         * Algorithms to apply to the reference result (default none = linear reference).
         * * `abs`: Take an absolute of the final result.
         * * `invert`: Invert the result relative to the reference value. Example: `ref 1: invert(0.2) = 0.8`.
         * * `log`: Use a logarithmic scale in the reference equation.
         */
        algorithms?: ('abs' | 'invert' | 'log')[]
        /** Default color to apply to the navigator display (can be overridden by the highlight). */
        color: SettingsColor
        /**
         * Interval at which to check the number of matching highlights as either
         * * a number, or
         * * a function that takes an increasing integer (0, 1, 2, ...) and returns the next interval value.
         */
        interval?: number | ((i: number) => number)
        /** Reference for the highlight value (default 1). */
        ref?: number
    } | null
    plotDisplay: {
        /** Default color to apply to highlights in this context (can be overridden by the highlight). */
        color: SettingsColor
        type: 'background' | 'overlay'
        /** Reference for the highlight value (default 1). */
        ref?: number
     } | null
     /** Is this set of highlights visible. */
    visible: boolean
}
/**
 * Style properties of a circle marker on the plot.
 */
export type PlotCircleStyles = {
    color: SettingsColor
    dasharray?: number[]
    radius: number
    show?: boolean
    style: string
    width: number
}
/**
 * Style properties of a line marker on the plot.
 */
export type PlotLineStyles = {
    color: SettingsColor
    dasharray?: number[]
    show?: boolean
    style: string
    width: number
}
/**
 * Signal part selected for closer inspection.
 */
export type PlotTraceSelection = {
    /** Selected channel. */
    channel: BiosignalChannel
    /** Crop dimensions of the selected signal. */
    crop: number[]
    /** Selection element dimensions as pixels from left edge of the overlay. */
    dimensions: number[]
    /** Element displaying the selection range. */
    getElement: () => HTMLDivElement
    /** Markers contained in this selection. */
    markers: SignalPoI[]
    /** Range of the selection as seconds of recording time. */
    range: number[]
    signal: SignalPart | null
}
/**
 * Appearance and interaction overrides for a scalp field map renderer.
 *
 * The lighting fields are exposed for retuning, not for taste. The defaults come from a measured sweep, and the one
 * change that reliably ruins the image is moving the key light towards the camera: a headlamp lights everything facing
 * the viewer almost equally and flattens the head to a silhouette.
 */
export type ScalpFieldRendererOptions = {
    /** Flat RGB (0..1) for a selected electrode marker. */
    activeElectrodeColor?: [number, number, number]
    /** RGBA (0..1) the canvas is cleared to. Defaults to transparent, so the panel behind shows through. */
    background?: [number, number, number, number]
    /** Flat RGB (0..1) for the field contours. */
    contourColor?: [number, number, number]
    /** Flat RGB (0..1) for an unselected electrode marker. */
    electrodeColor?: [number, number, number]
    /** Whether the renderer attaches its own pointer listeners for rotating the head. */
    interactive?: boolean
    /** Key light direction in *view* space, so it stays overhead as the head turns. */
    light?: [number, number, number]
    /** Strength of the baked ambient occlusion, 0 to 1. */
    occlusion?: number
    /** Ambient, diffuse and wrap terms of the shading model. */
    shade?: [number, number, number]
}
/**
 * Colour overrides for a 2D topogram canvas.
 *
 * Every value is a CSS colour string, and the literal `currentColor` is accepted as well: a canvas context cannot
 * resolve it, so the class reads the element's computed text colour at draw time instead. Use it for anything drawn
 * over the panel rather than over the field, or a light theme loses it.
 */
export type TopogramCanvasOptions = {
    /** Fill of a selected electrode marker. */
    activeElectrodeColor?: string
    /** Outline of a selected electrode marker. */
    activeElectrodeEdgeColor?: string
    /** Stroke of the field contours. Keep it lighter than `outlineColor`. */
    contourColor?: string
    /** Fill of an unselected electrode marker. */
    electrodeColor?: string
    /** Outline of an unselected electrode marker. */
    electrodeEdgeColor?: string
    /** Stroke of the head circle, nose and ears. */
    outlineColor?: string
}
/**
 * Highlight applied to the backdrop of a signal channel/channels.
 */
export type SignalHighlight = {
    /** List of channels that this highlight applies to (empty list means general highlight). */
    channels: number[]
    /**
     * Optional class name for this highlight.  When the parent ``HighlightContext`` has
     * ``classColors`` and ``colorMode === 'by-class'``, the display color is resolved from
     * ``classColors[class]`` rather than from the highlight's own ``color`` field.
     */
    class?: string
    /** End time in recording seconds. */
    end: number
    /** Descriptive label for the highlight. */
    label: string
    /** Start time in recording seconds. */
    start: number
    /** Should this highlight be visible. */
    visible: boolean
    /** Should this highlight be shown in the background. */
    background?: boolean
    /** Length of possible preceding and following collars. */
    collarLength?: number
    /** Optional override color for this highlight. */
    color?: SettingsColor
    /** Does this highlight have another, instantly following highlight. */
    hasNext?: boolean
    /** Does this highlight have another, instantly preceding highlight. */
    hasPrevious?: boolean
    /** Additional opacity multiplier for the highlight as a value or gradient range. */
    opacity?: number | number[]
    /** Is this part the actual highlight or a sliding "collar" around it. */
    type?: "collar" | "highlight"
    /** Optional numeric value for highlight (to compare with ref). */
    value?: number
}
/**
 * A point of interest on the signal.
 */
export type SignalPoI = {
    color: string
    id: number,
    index: number
    value: number
}
/**
 * BiosignalPlotConfig extended with WebGL specific options.
 */
export type WebGlPlotConfig = BiosignalPlotConfig & {
    powerPerformance?: "default" | "high-performance" | "low-power"
}
