/**
 * The geometry of a biosignal trace that holds whatever draws it: where a signal value lands vertically, and which
 * runs of its vertices are drawn in which colour.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalTrace,
    BiosignalTraceDrawSpan,
    BiosignalTraceRange,
    WebGlCompatibleColor,
} from '#types/plot'

/**
 * The vertical scale and offset, in clip space, that draw a range-mode trace: the lower value of `range` at the
 * bottom of its band and the upper at the top, so a channel read against a fixed scale (SpO2 between 50 and 100 %)
 * or one not centred on its isoelectric line (an ECG) fills its band. Polarity does not apply; the range names its
 * bottom and top.
 * @param range - The band and the values that span it.
 * @returns `[scale, offset]` such that a value `v` is drawn at `scale*v + offset`.
 */
export const rangeTransform = (range: BiosignalTraceRange): [number, number] => {
    const [low, high] = range.values
    // Clip space runs from -1 at the bottom to 1 at the top.
    const scale = 2*(range.top - range.bottom)/(high - low)
    return [scale, (2*range.bottom - 1) - scale*low]
}

/**
 * The runs of vertices that draw `trace`, in drawing order, each in one colour.
 *
 * A trace without colour segments is one run in its base colour over its draw span, or over every vertex that holds
 * data. A trace with colour segments is drawn in full: one run per segment, and one in the base colour for every
 * stretch no segment covers. Consecutive runs share their boundary vertex, so the line stays continuous across a
 * change of colour. A run of fewer than two vertices is no line and is left out.
 * @param trace - The trace to draw.
 */
export const traceDrawSpans = (trace: BiosignalTrace): BiosignalTraceDrawSpan[] => {
    const segments = trace.colorSegments
    if (!segments?.length) {
        const first = trace.drawSpan ? Math.max(0, trace.drawSpan[0]) : 0
        const end = trace.drawSpan ? Math.min(trace.pointCount, trace.drawSpan[1]) : trace.pointCount
        return end - first >= 2 ? [{ color: trace.color, count: end - first, first }] : []
    }
    const spans = [] as BiosignalTraceDrawSpan[]
    const last = trace.pointCount - 1
    if (last < 1) {
        return spans
    }
    /** Add the run between two vertices, both included. */
    const addSpan = (from: number, to: number, color: WebGlCompatibleColor) => {
        if (to > from) {
            spans.push({ color, count: to - from + 1, first: from })
        }
    }
    let cursor = 0
    for (const segment of segments) {
        const start = Math.max(cursor, Math.min(last, Math.round(segment.start)))
        const end = Math.max(start, Math.min(last, Math.round(segment.end)))
        // The stretch before this segment that no segment covers.
        addSpan(cursor, start, trace.color)
        addSpan(start, end, segment.color)
        cursor = Math.max(cursor, end)
    }
    // The stretch after the last segment.
    addSpan(cursor, last, trace.color)
    return spans
}

/**
 * The vertical scale and offset, in clip space, that draw `trace`: by its range where it has one, and otherwise by
 * its sensitivity, scale and polarity around its offset.
 * @param trace - The trace to draw.
 * @param heightInSensRefUnits - Height of the plot in sensitivity reference units.
 * @returns `[scale, offset]` such that a value `v` is drawn at `scale*v + offset`, where -1 is the bottom of the plot
 * and 1 the top.
 */
export const traceVerticalTransform = (
    trace: Pick<BiosignalTrace, 'offset' | 'polarity' | 'range' | 'scale' | 'sensitivity'>,
    heightInSensRefUnits: number,
): [number, number] => {
    if (trace.range) {
        return rangeTransform(trace.range)
    }
    // Clip space is two units high.
    return [2*10**trace.scale/(heightInSensRefUnits*trace.sensitivity)*trace.polarity, trace.offset*2 - 1]
}
