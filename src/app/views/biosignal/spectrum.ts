/**
 * Reading an EEG spectrum against its falling background: removing a segment's trend before the spectrum, fitting the
 * background as a power law, and finding the rhythm that stands out from it. The spectrum is the Welch estimate of
 * `fftAnalysis`.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/**
 * How far a peak must rise above the spectrum's falling trend to count as the dominant frequency, in standard
 * deviations of a spectral estimate with the whole window's scatter about the trend; `minPeakRise` turns it into a
 * rise. The scatter is measured rather than a fixed rise set because it depends on the range's length: a 2-second
 * range holds one spectral estimate and scatters several times as far as a 30-second one. Simulated background with
 * no rhythm reaches this once or twice in a hundred ranges, whatever the range's length.
 */
const MIN_PEAK_SCORE = 4

/**
 * How far a band's power must rise above the background's to count as elevated, in standard errors of the band's mean
 * power ratio: the window's robust scatter about the trend, converted from log10 to a ratio, over the square root of
 * the band's independent estimates. Those are half its bins for a signal of at least one analysis block, the Hann
 * window making each bin share about half its estimate with its neighbours, and fewer for a shorter signal, whose
 * zero-padding draws the bins closer together without adding estimates. Simulated
 * background with no rhythm reaches this about once in a hundred ranges at most, whether the range holds one spectral
 * estimate or many.
 */
const MIN_BAND_SCORE = 3.5

/**
 * How far above the fitted line a bin must stand to be left out of a peak-rejecting background fit, in robust standard
 * deviations of the scatter of the bins still in the fit.
 */
const PEAK_REJECTION_SCORE = 2

/** Most times a peak-rejecting background fit sets bins aside and fits again. */
const BACKGROUND_FIT_ROUNDS = 3

/** A power law fitted to a window of a spectrum, and the window's scatter about it. */
export type SpectralBackground = {
    /** Median of the window's residuals about the fit, in log10 power. */
    center: number
    /** Indices of the spectrum's bins the fit was made over. */
    bins: number[]
    /** Residual of each bin in `bins` about the fit, in log10 power. */
    residuals: number[]
    /** Robust standard deviation of the residuals, in log10 power. */
    spread: number
    /**
     * The fitted background power at a frequency.
     * @param frequency - Frequency in Hz, above 0.
     */
    powerAt (frequency: number): number
}

/**
 * The samples less their least-squares line, missing samples read as zero, i.e. as lying on the line. An offset or a
 * slow drift leaks through the spectral window into the lowest bins and, left in, outweighs any rhythm.
 * @param data - The samples, with NaN for a missing one.
 */
export function detrend (data: Float32Array) {
    let n = 0
    let sx = 0
    let sy = 0
    let sxx = 0
    let sxy = 0
    for (let i = 0; i < data.length; i++) {
        if (Number.isNaN(data[i])) {
            continue
        }
        n++
        sx += i
        sy += data[i]
        sxx += i*i
        sxy += i*data[i]
    }
    if (!n) {
        return new Float32Array(data.length)
    }
    const denominator = n*sxx - sx*sx
    const slope = denominator ? (n*sxy - sx*sy) / denominator : 0
    const intercept = (sy - slope*sx) / n
    return data.map((v, i) => Number.isNaN(v) ? 0 : v - intercept - slope*i)
}

/**
 * Fit the spectrum's background within a frequency window as a power law, by least squares in log-log space. EEG power
 * falls with frequency, so the background is what a rhythm is read against.
 * @param frequencyBins - Frequency of each bin in Hz, ascending.
 * @param psds - Power of each bin.
 * @param minFrequency - Lowest frequency of the window in Hz (included).
 * @param maxFrequency - Highest frequency of the window in Hz (included).
 * @param rejectPeaks - Fit the background beneath the window's rhythms instead of through them. A rhythm only adds power, so a fit over every bin is pulled up towards it and reports the rhythm as standing out by less than it does.
 * @returns The fit, or null when the window holds fewer than three bins with power.
 */
export function fitBackground (
    frequencyBins: number[],
    psds: number[],
    minFrequency: number,
    maxFrequency: number,
    rejectPeaks = false,
): SpectralBackground | null {
    const bins: number[] = []
    for (let i = 0; i < frequencyBins.length; i++) {
        const f = frequencyBins[i]
        if (f > 0 && f >= minFrequency && f <= maxFrequency && psds[i] > 0) {
            bins.push(i)
        }
    }
    if (bins.length < 3) {
        return null
    }
    const xs = bins.map(i => Math.log10(frequencyBins[i]))
    const ys = bins.map(i => Math.log10(psds[i]))
    /** Least-squares line through the window bins at the given positions, and every window bin's residual about it. */
    const fitLine = (positions: number[]) => {
        let sx = 0
        let sy = 0
        let sxx = 0
        let sxy = 0
        for (const k of positions) {
            sx += xs[k]
            sy += ys[k]
            sxx += xs[k]*xs[k]
            sxy += xs[k]*ys[k]
        }
        const n = positions.length
        const denominator = n*sxx - sx*sx
        const slope = denominator ? (n*sxy - sx*sy)/denominator : 0
        const intercept = (sy - slope*sx)/n
        return { intercept, residuals: ys.map((y, k) => y - (intercept + slope*xs[k])), slope }
    }
    let kept = bins.map((_i, k) => k)
    let line = fitLine(kept)
    if (rejectPeaks) {
        // Bins standing above the line are set aside and the line fitted again to the rest, until none stands out.
        // Only the upper side is trimmed, a rhythm having no counterpart below the background, and at least half the
        // window stays in the fit so that it remains the window's own.
        const minKept = Math.max(3, Math.ceil(bins.length/2))
        for (let round = 0; round < BACKGROUND_FIT_ROUNDS; round++) {
            const keptResiduals = kept.map(k => line.residuals[k])
            const keptCenter = median(keptResiduals)
            const keptSpread = 1.4826*median(keptResiduals.map(r => Math.abs(r - keptCenter)))
            const limit = keptCenter + PEAK_REJECTION_SCORE*keptSpread
            const next = kept.filter(k => line.residuals[k] <= limit)
            if (next.length === kept.length || next.length < minKept) {
                break
            }
            kept = next
            line = fitLine(kept)
        }
    }
    const { intercept, residuals, slope } = line
    const center = median(residuals)
    // The median absolute deviation, scaled to a normal distribution's standard deviation, which a strong peak does not
    // inflate as it would the standard deviation itself.
    const spread = 1.4826*median(residuals.map(r => Math.abs(r - center)))
    return {
        bins,
        center,
        residuals,
        spread,
        powerAt: (frequency: number) => 10**(intercept + slope*Math.log10(frequency)),
    }
}

/**
 * The frequency of the dominant spectral peak, or null when no peak rises `MIN_PEAK_SCORE` above the fitted background.
 * A peak is a bin above both its neighbours, the neighbours read from the whole spectrum so that the window's edge
 * bins are not peaks by default.
 *
 * Which of the peaks standing clear of the background is the dominant one depends on how the spectrum is read. Against
 * the background it is the one rising highest above it, which may be a small fast rhythm where the background has
 * fallen far. As plain power it is the one holding the most power. Either way a peak has to stand clear first: the
 * tallest peak of a spectrum with no rhythm is only the largest of its scatter, and nearly always among the lowest
 * frequencies.
 * @param frequencyBins - Frequency of each bin in Hz, ascending.
 * @param psds - Power of each bin.
 * @param background - The background fitted to the window the peak is looked for in.
 * @param measure - What the dominant peak has the most of: its `rise` above the background, or its `power`.
 */
export function dominantPeak (
    frequencyBins: number[],
    psds: number[],
    background: SpectralBackground | null,
    measure: 'power' | 'rise' = 'rise',
) {
    if (!background) {
        return null
    }
    const { bins, center, residuals, spread } = background
    const minRise = minPeakRise(spread)
    let frequency: number | null = null
    let highest = 0
    bins.forEach((i, k) => {
        if (i === 0 || i === psds.length - 1 || psds[i] <= psds[i - 1] || psds[i] < psds[i + 1]) {
            return
        }
        const rise = residuals[k] - center
        if (rise <= 0 || rise < minRise) {
            return
        }
        const height = measure === 'power' ? psds[i] : rise
        if (height > highest) {
            highest = height
            frequency = frequencyBins[i]
        }
    })
    return frequency as number | null
}

/**
 * How many times the background's power each band holds: the mean over the band's bins of each bin's power over the
 * background's typical power at it, the fit raised to the window's median residual, over the mean such ratios have
 * in plain background of the window's scatter. The mean is of the ratios rather than of their logarithms so that a
 * narrow peak counts at its full height. A band reaches from the previous band's
 * upper limit, or 0 Hz for the first, to its own, and is measured over its bins within the fitted window only.
 * @param frequencyBins - Frequency of each bin in Hz, ascending.
 * @param background - The fitted background.
 * @param bands - Upper limit of each band in Hz (excluded), ascending.
 * @param binsPerEstimate - Number of neighbouring bins that share one estimate: the analysis' `bandwidth` over its `resolution`.
 * @returns For each band, its power over the background's and how far that stands out, in standard errors of the
 *          band's mean ratio; null for a band with no bins in the window.
 */
export function bandExcesses (
    frequencyBins: number[],
    background: SpectralBackground,
    bands: number[],
    binsPerEstimate = 2,
) {
    const { bins, center, residuals, spread } = background
    const sums = bands.map(() => 0)
    const counts = bands.map(() => 0)
    bins.forEach((i, k) => {
        const band = bands.findIndex(upperLimit => frequencyBins[i] < upperLimit)
        if (band >= 0) {
            sums[band] += 10**(residuals[k] - center)
            counts[band]++
        }
    })
    // Mean over median of a spectral estimate with this spread. An estimate averaged from k blocks scatters as a gamma
    // distribution of shape k, whose mean lies above its median by close to a third of the squared spread of its
    // natural logarithm, from the single estimate's 1.44 down.
    const typicalRatio = 1 + (Math.LN10*spread)**2/3
    return bands.map((_, index) => {
        if (!counts[index]) {
            return null
        }
        // The ratios are to the window's median, and their mean lies above it by the skew of their scatter: 1.4 times
        // for a range holding a single spectral estimate, next to nothing for one averaging many. Left in, a band of
        // plain background reads as holding that much more than the background and stands out on its own.
        const excess = sums[index]/counts[index]/typicalRatio
        // A small scatter in log10 is a scatter of ln(10) times as much in the ratio.
        const error = Math.LN10*spread/Math.sqrt(Math.max(1, counts[index]/binsPerEstimate))
        return { excess, score: error ? (excess - 1)/error : excess > 1 ? Infinity : 0 }
    })
}

/**
 * The band holding the most power over the background's, or null when none rises `MIN_BAND_SCORE` above it.
 * @param frequencyBins - Frequency of each bin in Hz, ascending.
 * @param background - The fitted background.
 * @param bands - Upper limit of each band in Hz (excluded), ascending.
 * @param binsPerEstimate - Number of neighbouring bins that share one estimate: the analysis' `bandwidth` over its `resolution`.
 * @returns The band's index in `bands` and how many times the background's power it holds.
 */
export function elevatedBand (
    frequencyBins: number[],
    background: SpectralBackground | null,
    bands: number[],
    binsPerEstimate = 2,
) {
    if (!background || !bands.length) {
        return null
    }
    let best: { excess: number, index: number } | null = null
    bandExcesses(frequencyBins, background, bands, binsPerEstimate).forEach((band, index) => {
        if (band && band.excess > (best?.excess ?? 1) && band.score >= MIN_BAND_SCORE) {
            best = { excess: band.excess, index }
        }
    })
    return best as { excess: number, index: number } | null
}

/**
 * How far above the background's typical power a bin must rise to stand clear of it, in log10 power:
 * `MIN_PEAK_SCORE` standard deviations of a spectral estimate with the window's scatter.
 *
 * The scatter of a spectral estimate is lopsided in log power, and the more so the fewer blocks it averages: deep
 * dips are common and high values rare. Its cube root is close to normally distributed (the Wilson-Hilferty
 * approximation of a gamma distribution), so the deviations are counted there, where they are symmetric, and the
 * result brought back to log power. A range holding a single estimate then asks a peak for some 16 times the
 * background's power; counted in log power itself the same deviations would ask for 90 times, which a plain rhythm
 * seldom reaches. For a range averaging many estimates the two counts agree.
 * @param spread - Robust standard deviation of the window's residuals, in log10 power.
 */
function minPeakRise (spread: number) {
    return 3*Math.log10(1 + MIN_PEAK_SCORE*Math.LN10*spread/3)
}

/** The median of a list of numbers, which must not be empty. */
function median (values: number[]) {
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length/2)
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid])/2
}
