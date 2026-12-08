/**
 * The interruption overlay of the trend strips, painted onto a strip's canvas after everything else on it.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/**
 * Paint each interruption over the band from `top` to `bottom`, after whatever the strip drew there. The band is
 * cleared before the interruption colour is painted, so the colour, translucent by default, reads the same over the
 * strip's background whatever was drawn in the gap: an epoch computed from the signal beside a gap reaches into it.
 * @param ctx - The strip's drawing context.
 * @param interruptions - The recording's interruptions, in seconds of recording time.
 * @param pxPerSecond - Horizontal scale of the strip.
 * @param top - Top edge of the band in pixels.
 * @param bottom - Bottom edge of the band in pixels.
 * @param color - The interruption colour, as a CSS colour.
 */
export const paintGaps = (
    ctx: Pick<CanvasRenderingContext2D, 'clearRect' | 'fillRect' | 'fillStyle'>,
    interruptions: { start: number, duration: number }[],
    pxPerSecond: number,
    top: number,
    bottom: number,
    color: string,
) => {
    const height = bottom - top
    if (height <= 0) {
        return
    }
    ctx.fillStyle = color
    for (const { start, duration } of interruptions) {
        const x = Math.floor(start * pxPerSecond)
        const width = Math.max(Math.ceil(duration * pxPerSecond), 1)
        ctx.clearRect(x, top, width, height)
        ctx.fillRect(x, top, width, height)
    }
}
