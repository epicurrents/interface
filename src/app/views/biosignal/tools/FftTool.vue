<template>
    <div data-component="fft-tool">
        <div
            class="hzvalue"
            :style="cursorStyles"
        >{{ cursorValue }} <span v-if="cursorValue">Hz</span></div>
        <svg ref="fft"
            :viewBox="`0 0 ${svgWidth} ${svgHeight}`"
            class="fft"
            @pointermove="handleFftPointermove"
            @pointerleave="handleFftPointerleave"
        >
            <g v-for="(line, idx) in frequencyBandLines" :key="`fft-band-line-${idx}`">
                <line :x1="line.x" y1="0" :x2="line.x" :y2="svgHeight"
                    shape-rendering="crispEdges"
                    :stroke="settingsColorToRgba(
                        SETTINGS.tools.guideLine.color
                    )"
                    :stroke-width="SETTINGS.tools.guideLine.width"
                />
            </g>
            <g v-for="(band, idx) of SETTINGS.frequencyBands" :key="`fft-band-symbol-${idx}`">
                <text v-if="band.symbol"
                    :x="frequencyBandLines[idx-1] ? frequencyBandLines[idx-1].x + 5 : 5" y="15"
                    :fill="settingsColorToRgba(
                        SETTINGS.tools.guideLineSymbol.color
                    )"
                >{{ band.symbol }}</text>
            </g>
            <g v-for="(signal, idx) in signalProps" :key="`fft-signal-${idx}`">
                <polyline
                    :fill="settingsColorToRgba(
                        SETTINGS.tools.signals[idx].color,
                        0.1 * (idx !== selected ? 0.25 : 1)
                    )"
                    :stroke="settingsColorToRgba(
                        SETTINGS.tools.signals[idx].color,
                        (idx !== selected ? 0.25 : 1)
                    )"
                    :stroke-width="SETTINGS.tools.signals[idx].width"
                    :points="signal.points"
                />
            </g>
            <line v-if="flatten && activeSelection?.backgroundY !== null"
                x1="0" :y1="activeSelection?.backgroundY" :x2="svgWidth" :y2="activeSelection?.backgroundY"
                shape-rendering="crispEdges"
                :stroke="settingsColorToRgba(SETTINGS.tools.guideLine.color)"
                :stroke-width="SETTINGS.tools.guideLine.width"
                stroke-dasharray="4 4"
            />
            <circle v-if="!peakCount && activeSelection?.rhythm"
                :cx="activeSelection.rhythm.x"
                :cy="activeSelection.rhythm.y"
                :fill="settingsColorToRgba(SETTINGS.tools.signals[selected].color)"
                r="3"
            ></circle>
            <g v-if="peakCount && activeSelection">
                <circle v-for="(peak, idx) in activeSelection.peaks" :key="`fft-peak-${idx}`"
                    :cx="peak.x"
                    :cy="peak.y"
                    :fill="settingsColorToRgba(SETTINGS.tools.signals[selected].color)"
                    r="3"
                ></circle>
            </g>
            <g v-if="cursorPos">
                <line :x1="cursorPos" y1="0" :x2="cursorPos" :y2="svgHeight"
                    shape-rendering="crispEdges"
                    :stroke="settingsColorToRgba(
                        SETTINGS.tools.cursorLine.color
                    )"
                    :stroke-width="SETTINGS.tools.cursorLine.width"
                />
            </g>
        </svg>
        <div ref="fftinfo" class="fftinfo">
            <div class="header">
                <span>{{ peakCount ? $t('Peaks') : $t('Band') }}</span>
                <button
                    :class="['flatten', { 'active': flatten }]"
                    :aria-pressed="flatten"
                    :title="$t('Show the spectrum relative to its falling background')"
                    @click="flatten = !flatten"
                >{{ $t('Relative to background') }}</button>
            </div>
            <template v-if="activeSelection && peakCount">
                <div class="row" v-for="(peak, idx) in activeSelection.peaks" :key="`fft-peak-row-${idx}`">
                    <span class="label">{{ idx + 1 }}.</span>
                    <span class="value bold">{{ `${peak.frequency.toFixed(1)} Hz` }}</span>
                    <span class="value">{{ `${(peak.relative*100).toFixed(0)} %` }}</span>
                </div>
                <div v-if="!activeSelection.peaks.length" class="row">
                    <span class="label">{{ $t('No peaks') }}</span>
                </div>
            </template>
            <template v-else-if="activeSelection">
                <div class="row">
                    <span class="label wide">{{ $t('Dominant rhythm') }}</span>
                    <span class="value bold">{{
                        activeSelection.rhythm ? `${activeSelection.rhythm.frequency.toFixed(1)} Hz` : '–'
                    }}</span>
                </div>
                <hr />
                <div v-for="(band, idx) in activeSelection.frequencyBandProperties" :key="`fft-psd-row-${idx}`"
                    class="row"
                >
                    <span class="label">{{ $t(band.name, {}, true) }}</span>
                    <span :class="[
                        'value',
                        { 'bold': band.topAbsolute },
                    ]">{{ formatBandShare(band) }}</span>
                    <span :class="[
                        'value',
                        { 'bold': band.topFrequency },
                    ]">{{ formatBandPeak(band) }}</span>
                </div>
            </template>
        </div>
    </div>
</template>

<script lang="ts">
/**
 * FFT analysis tool: the spectra of up to three selections, drawn as power or as power relative to the falling
 * background fitted to the shown frequency range, with the frequency band shares and the dominant rhythm of the
 * selected one.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { defineComponent, reactive, ref, Ref, PropType } from "vue"
import { T } from "#i18n"
import { fftAnalysis } from "@epicurrents/core/util"
import { BiosignalChannel } from "@epicurrents/core/types"
import { settingsColorToRgba, settingsDashArrayToSvgStrokeDasharray } from "@epicurrents/core/util"
import type { PlotTraceSelection } from "#types/plot"
import { useStore } from "vuex"
import { useBiosignalContext } from "#config"
import { bandExcesses, detrend, dominantPeak, elevatedBand, fitBackground } from "#app/views/biosignal/spectrum"
import type { SpectralBackground } from "#app/views/biosignal/spectrum"

/**
 * Lowest frequency the spectrum is scaled to and its background fitted from, in Hz. The bins below it hold what is left
 * of an offset or a slow drift after detrending, and would otherwise set the scale.
 */
const LOWEST_FREQUENCY = 0.5

type SignalProperties = {
    /** Height of the fitted background in the plot, drawn relative to the background; null without a fit. */
    backgroundY: number | null
    channel: BiosignalChannel
    data: Float32Array
    frequencyBandProperties: {
        name: string
        absolute: number
        /**
         * How many times the background's power the band holds, while the spectrum is drawn relative to its
         * background; null otherwise and for the DC row.
         */
        excess: number | null
        average: number
        peakFrequency: number
        relativeAbsolute: number
        relativeAverage: number
        topAbsolute: boolean
        topAverage: boolean
        topFrequency: boolean
    }[]
    peaks: {
        frequency: number
        relative: number
        x: number
        y: number
    }[]
    points: string
    /**
     * The dominant rhythm and its place in the plot, or null without one: of the peaks standing clear of the
     * background, the one holding the most power, or with the spectrum drawn relative to its background, the one
     * standing highest above it.
     */
    rhythm: { frequency: number, x: number, y: number } | null
}

export default defineComponent({
    name: 'FftTool',
    props: {
        data: {
            type: Object as PropType<PlotTraceSelection[]>,
            required: true,
        },
        height: {
            type: Number,
            required: true,
        },
        maxFrequency: {
            type: Number,
            default: 30,
        },
        peakCount: {
            type: Number,
            default: 0,
        },
        selected: {
            type: Number,
            required: true,
        },
        width: {
            type: Number,
            required: true,
        },
    },
    setup (props) {
        const maxHz = ref(props.maxFrequency)
        const frequencyBandLines = ref([] as { value: number, x: number }[])
        const cursorPos = ref(0)
        const cursorValue = ref('')
        /** Whether the spectra are drawn relative to their fitted background rather than as power. */
        const flatten = ref(false)
        const activeSelection = null as SignalProperties | null
        // Make a copy of the properties to avoid modifying the original selection.
        const signalProps = reactive(props.data.map(d => {
            return {
                backgroundY: null,
                channel: d.channel,
                data: d.signal?.data,
                frequencyBandProperties: [],
                peaks: [],
                points: '',
                rhythm: null,
            } as SignalProperties
        }) as SignalProperties[])
        const fft = ref<SVGElement>() as Ref<SVGElement>
        const fftinfo = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const window = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        return {
            activeSelection,
            fft,
            fftinfo,
            cursorPos,
            cursorValue,
            flatten,
            frequencyBandLines,
            maxHz,
            signalProps,
            window,
            // Imported methods
            settingsColorToRgba,
            settingsDashArrayToSvgStrokeDasharray,
            // Shorthands
            ...useBiosignalContext(useStore()),
        }
    },
    watch: {
        data () {
            this.calculateFfts()
        },
        flatten () {
            this.calculateFfts()
        },
        height () {
            this.calculateFfts()
        },
        selected (value: number) {
            this.activeSelection = this.signalProps[value]
        },
        width () {
            this.calculateFfts()
        },
    },
    computed: {
        cursorStyles (): string {
            let styles = ''
            if (this.cursorPos < this.svgWidth - 70) {
                const cursorEdge = this.cursorPos + this.SETTINGS.tools.cursorLine.width/2
                // Add a little extra padding.
                styles += `left:${cursorEdge + 5}px;`
                styles += `text-align:left;`
            } else {
                const cursorEdge = this.svgWidth - this.cursorPos + this.SETTINGS.tools.cursorLine.width/2
                // Side panel width + SVG border width + extra padding.
                styles += `right:${300 + 1 + cursorEdge + 5}px;`
                styles += `text-align:right;`
            }
            return styles
        },
        svgHeight (): number {
            // Remove border widths.
            return this.height - 2
        },
        svgWidth (): number {
            // Reduce side panel and border widths.
            return this.width - 300 - 2
        },
    },
    methods: {
        /**
         * Override the default I18n translate method.
         * Returns a component-specific translation (default) or a
         * general translation (fallback) for the given key string.
         */
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        calculateFfts () {
            // Optional on `CommonBiosignalSettings` — modalities without a
            // canonical band taxonomy (e.g. accelerometry) leave it unset and
            // the FFT spectrum draws without guidelines or per-band rows.
            const bands = this.SETTINGS.frequencyBands ?? []
            // Add guidelines
            this.frequencyBandLines.splice(0)
            for (const band of bands) {
                // Add guideline if it is within visible plot range
                if (this.maxHz > band.upperLimit) {
                    this.frequencyBandLines.push({
                        value: band.upperLimit,
                        x: (band.upperLimit/this.maxHz)*this.svgWidth,
                    })
                }
            }
            for (const sig of this.signalProps) {
                if (!sig.data) {
                    continue
                }
                // A gap in the recording arrives as NaN samples, which detrending reads as lying on the segment's
                // trend.
                const fft = fftAnalysis(detrend(sig.data), sig.channel.samplingRate)
                if (!fft.frequencyBins.length || !fft.resolution) {
                    continue
                }
                const background = fitBackground(fft.frequencyBins, fft.psds, LOWEST_FREQUENCY, this.maxHz)
                // The drawn value of each bin: its power, or its power relative to the fitted background.
                const values = fft.psds.map((psd, i) => {
                    if (!this.flatten) {
                        return psd
                    }
                    const level = background && fft.frequencyBins[i] > 0
                                ? psd/background.powerAt(fft.frequencyBins[i])
                                : 0
                    return Number.isFinite(level) ? level : 0
                })
                // Scaled to the bins from LOWEST_FREQUENCY up to the shown maximum; bins outside them may run off the
                // plot. NaN is ignored as a final safety net against any residual non-finite value.
                let valueMax = 0
                for (let i = 0; i < values.length; i++) {
                    const f = fft.frequencyBins[i]
                    const inRange = f >= LOWEST_FREQUENCY && f <= this.maxHz
                    if (inRange && Number.isFinite(values[i]) && values[i] > valueMax) {
                        valueMax = values[i]
                    }
                }
                const fftMax = 1.25*valueMax || 1
                const yOf = (value: number) => Math.max(0, this.svgHeight*(1 - value/fftMax))
                sig.backgroundY = this.flatten && background ? yOf(10**background.center) : null
                // The rhythm is read off the spectrum as it is drawn, so that the figure, the mark and the plot agree:
                // of the peaks standing clear of the background, the one holding the most power, or relative to the
                // background, the one standing highest above it.
                const rhythm = dominantPeak(fft.frequencyBins, fft.psds, background, this.flatten ? 'rise' : 'power')
                const rhythmBin = rhythm === null ? -1 : fft.frequencyBins.indexOf(rhythm)
                sig.rhythm = rhythm === null ? null : {
                    frequency: rhythm,
                    x: (rhythm/this.maxHz)*this.svgWidth,
                    y: yOf(values[rhythmBin]),
                }
                // Calculate guideline positions and frequency band power densities
                sig.frequencyBandProperties.splice(0)
                // Start with the DC band
                sig.frequencyBandProperties.push({
                    name: this.$t('DC'),
                    absolute: fft.psds[0],
                    excess: null,
                    average: fft.psds[0],
                    peakFrequency: 0,
                    relativeAbsolute: 0,
                    relativeAverage: 0,
                    topAbsolute: false,
                    topAverage: false,
                    topFrequency: false,
                })
                let totalPower = fft.psds[0]
                let totalAverage = fft.psds[0]
                let startIndex = 1
                let peakFrequency = 0
                let peakPower = fft.psds[0]
                let topAbsolute = fft.psds[0]
                let topAverage = fft.psds[0]
                for (const band of bands) {
                    let powerDensity = 0
                    let binsInBand = 0
                    let bandPeakFrequency = 0
                    let bandPeakPower = 0
                    const endIndex = Math.ceil(band.upperLimit/fft.resolution)
                    for (let i=startIndex; i<endIndex; i++) {
                        powerDensity += fft.psds[i]
                        totalPower += fft.psds[i]
                        binsInBand++
                        if (fft.psds[i] > bandPeakPower) {
                            bandPeakFrequency = fft.frequencyBins[i]
                            bandPeakPower = fft.psds[i]
                            if (bandPeakPower > peakPower) {
                                peakPower = bandPeakPower
                                peakFrequency = bandPeakFrequency
                            }
                        }
                    }
                    const average = powerDensity/binsInBand
                    sig.frequencyBandProperties.push({
                        name: band.name,
                        absolute: powerDensity,
                        excess: null,
                        average: average,
                        peakFrequency: bandPeakFrequency,
                        relativeAbsolute: 0,
                        relativeAverage: 0,
                        topAbsolute: false,
                        topAverage: false,
                        topFrequency: false,
                    })
                    if (powerDensity > topAbsolute) {
                        topAbsolute = powerDensity
                    }
                    if (average > topAverage) {
                        topAverage = average
                    }
                    totalAverage += average
                    // Start from current endIndex on next round
                    startIndex = endIndex
                }
                // Calculate relative power densities. A silent selection (post-NaN sanitisation
                // of an all-interruption gap) gives totalPower / totalAverage of 0, so guard the
                // divisions — relativeAbsolute/Average display as 0 % rather than NaN %.
                for (const band of sig.frequencyBandProperties) {
                    band.relativeAbsolute = totalPower ? band.absolute/totalPower : 0
                    band.relativeAverage = totalAverage ? band.average/totalAverage : 0
                    if (!Number.isFinite(band.relativeAbsolute)) {
                        band.relativeAbsolute = 0
                    }
                    if (!Number.isFinite(band.relativeAverage)) {
                        band.relativeAverage = 0
                    }
                    if (!Number.isFinite(band.peakFrequency)) {
                        band.peakFrequency = 0
                    }
                    if (!Number.isFinite(band.absolute)) {
                        band.absolute = 0
                    }
                    if (!Number.isFinite(band.average)) {
                        band.average = 0
                    }
                }
                // Mark the band of the dominant rhythm, or without one, of the bin holding the most power.
                if (rhythm !== null) {
                    peakFrequency = rhythm
                }
                if (!peakFrequency) {
                    sig.frequencyBandProperties[0].topFrequency = true
                } else {
                    for (let i=1; i<sig.frequencyBandProperties.length; i++) {
                        if (bands[i-1].upperLimit > peakFrequency) {
                            sig.frequencyBandProperties[i].topFrequency = true
                            break
                        }
                    }
                }
                // Mark top relative power band
                for (const band of sig.frequencyBandProperties) {
                    if (band.average === topAverage) {
                        band.topAverage = true
                    }
                    if (band.absolute === topAbsolute) {
                        band.topAbsolute = true
                    }
                }
                if (this.flatten) {
                    this.markBandsAgainstBackground(
                        sig, fft.frequencyBins, values, background, rhythm, fft.bandwidth/fft.resolution,
                    )
                }
                // Construct the SVG plot
                const points = [] as string[]
                for (let i=0; i<fft.frequencyBins.length; i++) {
                    points.push(`${(fft.frequencyBins[i]/this.maxHz)*this.svgWidth},${yOf(values[i])}`)
                }
                points.push(`${this.svgWidth + 1},${yOf(values[values.length - 1])}`)
                points.push(`${this.svgWidth + 1},${this.svgHeight + 1}`)
                points.push(`-1,${this.svgHeight + 1}`)
                points.push(`-1,${yOf(values[0])}`)
                points.push(`${(fft.frequencyBins[0]/this.maxHz)*this.svgWidth},${yOf(values[0])}`)
                sig.points = points.join(', ')
                // Top-N spectral peaks — for modalities without a band taxonomy
                // (e.g. accelerometry) the right panel lists these by magnitude
                // and they are marked on the spectrum. DC (bin 0) is skipped: the
                // tremor band of interest sits above the high-pass corner.
                sig.peaks = []
                if (this.peakCount > 0) {
                    const maxBin = Math.min(fft.frequencyBins.length - 1, Math.floor(this.maxHz/fft.resolution))
                    const candidates = [] as { frequency: number, magnitude: number }[]
                    for (let i=1; i<maxBin; i++) {
                        if (fft.psds[i] > fft.psds[i - 1] && fft.psds[i] >= fft.psds[i + 1]) {
                            candidates.push({ frequency: fft.frequencyBins[i], magnitude: fft.psds[i] })
                        }
                    }
                    candidates.sort((a, b) => b.magnitude - a.magnitude)
                    const peakRef = candidates[0]?.magnitude || 1
                    sig.peaks = candidates.slice(0, this.peakCount).map(p => ({
                        frequency: p.frequency,
                        relative: p.magnitude/peakRef,
                        x: (p.frequency/this.maxHz)*this.svgWidth,
                        y: yOf(values[fft.frequencyBins.indexOf(p.frequency)]),
                    }))
                }
            }
        },
        /**
         * The band's value in the peak column: the frequency of its highest point in the plot, or DC for the DC row
         * when DC holds the highest power.
         * @param band - The band's row.
         */
        formatBandPeak (band: SignalProperties['frequencyBandProperties'][number]) {
            if (band.peakFrequency) {
                return `${band.peakFrequency.toFixed(1)} Hz`
            }
            if (this.flatten) {
                return band.excess === null ? '–' : ''
            }
            return band.topFrequency ? 'DC' : ''
        },
        /**
         * The band's value in the share column: its share of the power, or with the spectrum drawn relative to its
         * background, how many times the background it holds.
         * @param band - The band's row.
         */
        formatBandShare (band: SignalProperties['frequencyBandProperties'][number]) {
            if (this.flatten) {
                return band.excess === null ? '–' : `${band.excess.toFixed(1)} ×`
            }
            return `${(band.relativeAbsolute*100).toFixed(1)} %`
        },
        handleFftPointerleave () {
            this.cursorPos = 0
            this.cursorValue = ''
        },
        handleFftPointermove (event: PointerEvent) {
            const contLeft = this.fft.getBoundingClientRect().left
            this.cursorPos = event.clientX - contLeft
            this.cursorValue = (
                // Prevent fringe values from showing at the edges of the SVG.
                Math.min(
                    Math.max(0, this.maxHz*this.cursorPos/this.svgWidth),
                    this.maxHz
                )
            ).toFixed(2)
        },
        /**
         * Mark the band rows by the spectrum drawn relative to its background: each band's average excess over the
         * background and its highest point within the fitted window, the band `elevatedBand` chooses in bold, and the
         * band holding the dominant rhythm, if any.
         * @param sig - The selection whose band rows are marked.
         * @param frequencyBins - Frequency of each bin in Hz.
         * @param values - Each bin's power relative to the background, as drawn.
         * @param background - The fitted background, or null without one.
         * @param rhythm - Frequency of the dominant rhythm in Hz, or null.
         * @param binsPerEstimate - Number of neighbouring bins that share one estimate.
         */
        markBandsAgainstBackground (
            sig: SignalProperties,
            frequencyBins: number[],
            values: number[],
            background: SpectralBackground | null,
            rhythm: number | null,
            binsPerEstimate: number,
        ) {
            const limits = (this.SETTINGS.frequencyBands ?? []).map(b => b.upperLimit)
            const excesses = background ? bandExcesses(frequencyBins, background, limits, binsPerEstimate) : []
            const elevated = elevatedBand(frequencyBins, background, limits, binsPerEstimate)
            // The DC row lies outside the fitted window.
            const [dc, ...rows] = sig.frequencyBandProperties
            Object.assign(dc, { excess: null, peakFrequency: 0, topAbsolute: false, topFrequency: false })
            rows.forEach((row, index) => {
                const lower = index ? limits[index - 1] : 0
                let peak = 0
                let peakValue = 0
                for (const i of background?.bins ?? []) {
                    const f = frequencyBins[i]
                    if (f >= lower && f < limits[index] && values[i] > peakValue) {
                        peak = f
                        peakValue = values[i]
                    }
                }
                row.excess = excesses[index]?.excess ?? null
                row.peakFrequency = peak
                row.topAbsolute = elevated?.index === index
                row.topFrequency = rhythm !== null && rhythm >= lower && rhythm < limits[index]
            })
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        this.calculateFfts()
        this.activeSelection = this.signalProps[this.selected]
    },
})
</script>

<style scoped>
[data-component="fft-tool"] {
    flex: 3 3 0px;
    display: flex;
    flex-wrap: nowrap;
    position: relative;
    overflow: hidden;
}
.hzvalue {
    display: inline-block;
    position: absolute;
    top: 0.5rem;
    background-color: var(--epicv-background);
    pointer-events: none;
}
.fft {
    border: solid 1px var(--epicv-border-faint);
}
.fftinfo {
    flex: 300px 0 0;
}
    .fftinfo > .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: calc(100% - 10px);
        height: 24px;
        line-height: 24px;
        border-bottom: 1px solid var(--epicv-border-faint);
        margin: 0 0 5px 10px;
        font-variant: small-caps;
    }
    .fftinfo > .header > .flatten {
        background: none;
        border: none;
        border-radius: 3px;
        color: var(--wa-color-brand-on-quiet);
        cursor: pointer;
        font: inherit;
        font-size: 0.75rem;
        font-variant: normal;
        height: 20px;
        line-height: 20px;
        padding: 0 0.4rem;
        white-space: nowrap;
    }
        .fftinfo > .header > .flatten:hover {
            background: var(--epicv-background-hover);
        }
        .fftinfo > .header > .flatten.active {
            background: var(--wa-color-brand-fill-quiet);
        }
    .fftinfo > .row {
        height: 25px;
        line-height: 25px;
        padding: 0 10px;
    }
    .fftinfo > .row > .label {
        display: inline-block;
        width: 40%;
    }
        /* A label with no band value column beside it, which may take that column's width. */
        .fftinfo > .row > .label.wide {
            width: 70%;
            white-space: nowrap;
        }
    .fftinfo > .row > .value {
        display: inline-block;
        width: 30%;
    }
        .fftinfo > .row > .value.bold {
            font-weight: bold;
        }
    .fftinfo > hr {
        margin: 4px 0 4px 10px;
    }
</style>
