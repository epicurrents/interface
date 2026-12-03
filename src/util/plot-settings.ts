/**
 * How the settings of a biosignal module name the plot it draws on and the width of its traces.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { BiosignalPlotRenderer } from '#types/plot'

/** The settings of a biosignal module that choose its plot and how much of a signal is drawn on it. */
export type ModulePlotSettings = {
    downsampleToPixels?: boolean
    plotRenderer?: BiosignalPlotRenderer
    trace?: {
        width?: TraceWidthSetting
    }
}

/** A trace width in CSS pixels, as one value or as a value per channel type with an optional `default`. */
export type TraceWidthSetting = number | { [type: string]: number }

/**
 * The event dispatched on the application state when the WebGL plot has lost its context for good, at which the
 * renderer `auto` has come to mean the canvas plot.
 */
export const WEBGL_PLOT_LOST_EVENT = 'webgl-plot-lost'

const RENDERERS = ['auto', 'canvas', 'webgl'] as const

/** `width` where it is a width a line can have, and one pixel otherwise. */
const validWidth = (width: unknown) => typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 1

/**
 * The renderer to ask a plot of for a module with `settings`: its `plotRenderer`, except that `auto` with any trace
 * wider than one pixel is `canvas`, since the WebGL plot draws every line one pixel wide. A renderer named in the
 * settings stands whatever the width, and a missing or unknown one is `auto`.
 * @param settings - The module's settings, of which `plotRenderer` and `trace.width` are read.
 */
export const modulePlotRenderer = (settings?: ModulePlotSettings | null): BiosignalPlotRenderer => {
    const renderer = RENDERERS.find(name => name === settings?.plotRenderer) ?? 'auto'
    if (renderer !== 'auto') {
        return renderer
    }
    const width = settings?.trace?.width
    const widest = width !== null && typeof width === 'object'
                 ? Math.max(1, ...Object.values(width).map(validWidth))
                 : validWidth(width)
    return widest > 1 ? 'canvas' : 'auto'
}

/**
 * The pixel columns the traces of a module with `settings` are reduced to on a plot `width` CSS pixels wide: the
 * device pixels across it where `downsampleToPixels` is set, and zero, which draws every datapoint, where it is not.
 * @param settings - The module's settings, of which `downsampleToPixels` is read.
 * @param width - Width of the plot in CSS pixels.
 * @param pixelRatio - Device pixels per CSS pixel.
 */
export const traceColumnsFor = (settings: ModulePlotSettings | null | undefined, width: number, pixelRatio = 1) => {
    if (!settings?.downsampleToPixels || !(width > 0)) {
        return 0
    }
    return Math.round(width*(pixelRatio > 0 ? pixelRatio : 1))
}

/**
 * The width, in CSS pixels, of a trace of a channel of `type` under the setting `width`: the setting itself where
 * it is one value, and otherwise its value for the type, then its `default`. One pixel where none of them is a
 * width.
 * @param width - The module's `trace.width` setting.
 * @param type - Type of the channel the trace draws.
 */
export const traceWidthFor = (width: TraceWidthSetting | null | undefined, type?: string) => {
    if (width !== null && typeof width === 'object') {
        return validWidth((type ? width[type] : undefined) ?? width.default)
    }
    return validWidth(width)
}
