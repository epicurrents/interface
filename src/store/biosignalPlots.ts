/**
 * The biosignal plots of the runtime, one per renderer, and the choice between them.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import CanvasPlot from '#components/plots/biosignal/CanvasPlot'
import WebGlPlot from '#components/plots/biosignal/WebGlPlot'
import { T } from '#i18n'
import type { BiosignalPlot, BiosignalPlotRenderer } from '#types/plot'
import { Log } from 'scoped-event-log'

const SCOPE = "BiosignalPlots"

/** What the user is told once a plot asked for as `auto` has to be the canvas plot. */
const FALLBACK_NOTICE = 'This browser gives no WebGL context. Signals are drawn on a 2D canvas, which is slower.'

/** The key of each renderer's plot in the runtime's `plots`. */
export const BIOSIGNAL_PLOT_KEYS = {
    canvas: 'biosignal-canvas',
    webgl: 'biosignal',
} as const

/**
 * A function answering the plot of a renderer from `plots`, creating it on the first call that names it. `auto` is
 * the WebGL plot where the browser gives out a WebGL context and the canvas plot where it does not; the first time
 * it is the canvas plot, a warning is logged and announced to the user. A renderer asked for by name is answered as
 * asked, so `webgl` in a browser without WebGL is a plot that draws nothing.
 *
 * A WebGL plot that loses its context for good makes WebGL unavailable, so `auto` is the canvas plot from then on,
 * with the same warning. `onWebGlLost` is called at that point, for whoever holds the WebGL plot to ask again.
 * @param plots - The runtime's plots, which the function reads and adds to.
 * @param onWebGlLost - Called when the WebGL plot has lost its context and the browser gives no new one.
 */
export const biosignalPlotProvider = (plots: Map<string, BiosignalPlot | null>, onWebGlLost?: () => void) => {
    let fallbackReported = false
    return (renderer: BiosignalPlotRenderer = 'auto') => {
        const resolved = resolvePlotRenderer(renderer)
        if (renderer === 'auto' && resolved === 'canvas' && !fallbackReported) {
            fallbackReported = true
            // Where no locale is loaded the translation is empty, and the logged line is announced as it is.
            Log.warn(FALLBACK_NOTICE, SCOPE, { announce: T(FALLBACK_NOTICE) || true })
        }
        const key = BIOSIGNAL_PLOT_KEYS[resolved]
        let plot = plots.get(key)
        if (!plot) {
            if (resolved === 'canvas') {
                plot = new CanvasPlot()
            } else {
                const webGlPlot = new WebGlPlot()
                webGlPlot.onContextFailure(onWebGlLost ?? null)
                plot = webGlPlot
            }
            plots.set(key, plot)
        }
        return plot
    }
}

/**
 * The renderer that draws a plot asked for as `renderer`: `auto` is `webgl` where the browser gives out a WebGL
 * context and `canvas` where it does not, and the other two are themselves.
 */
export const resolvePlotRenderer = (renderer: BiosignalPlotRenderer) => {
    if (renderer !== 'auto') {
        return renderer
    }
    return WebGlPlot.isAvailable() ? 'webgl' : 'canvas'
}
