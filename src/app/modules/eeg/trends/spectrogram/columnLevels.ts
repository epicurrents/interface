/**
 * The level the spectrogram draws for each frequency bin of one epoch. EEG power falls steeply with frequency, so raw
 * power puts most of every epoch in its lowest bins; the levels scale it either by frequency or against the falling
 * background fitted to the epoch with `fitBackground`. Both display modes then scale the levels to the epoch's own:
 * power mode to its largest level, proportion mode to their sum.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { fitBackground } from '#app/views/biosignal/spectrum'

/**
 * Lowest frequency the background is fitted from, in Hz. The 0–1 Hz bin holds what the trend's 0.5 Hz pre-filter
 * leaves of slow drift, which would bend the fit.
 */
const FIT_MIN_FREQUENCY = 1

/**
 * The levels of one epoch's bins: each bin's power weighted by its frequency, or relative to a power law fitted to the
 * epoch's spectrum. Bin `k` covers `k` to `k + 1` Hz. A missing, non-finite or non-positive power reads as zero, and an
 * epoch whose background cannot be fitted has every level at zero, as a gap epoch has.
 * @param power - The trend's flat signal, one run of `bins` values per epoch.
 * @param start - Index of the epoch's first bin in `power`.
 * @param bins - Number of bins per epoch.
 * @param relativeToBackground - Scale against the fitted background rather than by frequency.
 */
export function columnLevels (power: ArrayLike<number>, start: number, bins: number, relativeToBackground: boolean) {
    const values: number[] = []
    for (let k = 0; k < bins; k++) {
        const v = power[start + k]
        values.push(v > 0 && Number.isFinite(v) ? v : 0)
    }
    if (!relativeToBackground) {
        return values.map((v, k) => v*(k + 1))
    }
    const frequencies = values.map((_v, k) => k + 0.5)
    // Fitted beneath the epoch's rhythms: one fitted through them would draw each as standing out by less than it does.
    const background = fitBackground(frequencies, values, FIT_MIN_FREQUENCY, bins, true)
    if (!background) {
        return values.map(() => 0)
    }
    return values.map((v, k) => {
        const level = v/background.powerAt(frequencies[k])
        return Number.isFinite(level) ? level : 0
    })
}
