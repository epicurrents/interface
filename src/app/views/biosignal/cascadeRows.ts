/**
 * Pixel geometry of cascade rows: the band each row's trace occupies on screen, and the row a vertical position falls
 * on. Rows are taken from the channels' own offsets rather than equal shares of the height, because the layout keeps a
 * margin above the first row and below the last, and equal shares drift from the traces by up to half a row.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/** A row's band in pixels from the top of the plot. */
export type RowBand = {
    height: number
    top: number
}

/** A row channel's offset, as fractions of the plot height from its bottom; absent before the first layout. */
export type RowOffset = {
    bottom: number
    top: number
} | null | undefined

/**
 * The band of each row, from its channel's offset. A row without an offset gets an equal share of the height.
 * @param offsets - The offset of each row's channel, in row order.
 * @param height - Height of the plot in pixels.
 */
export const cascadeRowBands = (offsets: RowOffset[], height: number): RowBand[] => {
    return offsets.map((offset, row) => {
        if (offset) {
            return { height: (offset.top - offset.bottom)*height, top: (1 - offset.top)*height }
        }
        return { height: height/offsets.length, top: row*height/offsets.length }
    })
}

/**
 * The row whose band is centred nearest to a vertical position, so a position in the margin between two rows belongs
 * to the closer one, and one above the first or below the last row to that row. Answers 0 when there are no rows.
 * @param bands - Row bands, as from `cascadeRowBands`.
 * @param y - Vertical position in pixels from the top of the plot.
 */
export const rowAtY = (bands: RowBand[], y: number) => {
    let nearest = 0
    let distance = Infinity
    bands.forEach((band, row) => {
        const d = Math.abs(y - (band.top + band.height/2))
        if (d < distance) {
            nearest = row
            distance = d
        }
    })
    return nearest
}
