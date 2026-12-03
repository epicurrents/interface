/**
 * Composable for the channel survey: one time range across the whole montage, measured for amplitude and dominant
 * frequency on every visible channel. Holds the range and the measures, and reads and measures the range again when
 * it moves or the montage, filters or settings change.
 *
 * Measuring takes one read of every channel, made exempt from displacement so that a page draw cannot drop it. One
 * read is in flight at a time: a change while it runs makes that read's measures obsolete and is measured once the read
 * ends, so a drag never queues a read per pointer move.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { reactive } from 'vue'
import { Log } from 'scoped-event-log'
import type { BiosignalChannel, BiosignalResource } from '@epicurrents/core/types'
import { amplitudeInChannelUnit, surveySignal, type SurveyMeasures, type SurveyOptions } from './channelSurvey'

/** Delay between the last change to a range being dragged and measuring it, in milliseconds. */
const DRAG_MEASURE_DELAY = 150
/**
 * Shortest range surveyed, in seconds. The spectrum's bins lie about 0.5 Hz apart at any length, but a range resolves
 * only about the inverse of its length, 2 Hz at this one, so a shorter range says little.
 */
export const MIN_SURVEY_LENGTH = 0.5

/** The measures of one visible channel, in the order the channels are drawn. */
export type SurveyRow = {
    /** Amplitude in `unit`, or null when it could not be measured. */
    amplitude: number | null
    /** The band holding the most power over the falling background within the window, or null when none stands out. */
    band: SurveyMeasures['band']
    /** The channel's baseline as a fraction of the plot height from the bottom, which the row is drawn level with. */
    baseline: number
    /** CSS colour the row is shown in, its channel's trace colour, or null for the text's own colour. */
    color: string | null
    /** Dominant frequency in Hz, or null when there is none within the window. */
    frequency: number | null
    label: string
    unit: string
}

/**
 * Hold and measure a channel survey of `resource`.
 * @param resource - The recording surveyed.
 * @param options - The measuring options, read at each measuring.
 * @param scope - Scope of the log messages.
 * @param colorOf - The CSS colour a channel's row is shown in, null for the text's own; a viewer that colours its traces gives its rows the same colours.
 * @param isSurveyed - Whether a channel is measured; a channel that is not has a row with no measures.
 */
export function useChannelSurvey (
    resource: BiosignalResource,
    options: () => SurveyOptions,
    scope: string,
    colorOf: (channel: BiosignalChannel) => string | null = () => null,
    isSurveyed: (channel: BiosignalChannel) => boolean = () => true,
) {
    const survey = reactive({
        /** How the amplitudes in `rows` were measured, or with no rows, how the next ones will be. */
        amplitudeMode: options().amplitude,
        /** Whether the rows are being measured again; the rows shown are those of the last measuring. */
        loading: false,
        /** The surveyed range in recording seconds, start before end, or null with no survey. */
        range: null as [number, number] | null,
        rows: [] as SurveyRow[],
    })
    /** Bumped by every change that makes a measuring in progress obsolete. */
    let generation = 0
    let inFlight = false
    let stale = false
    let timer = 0

    /** Channels in the order the plot draws them, with kept variants left out. */
    function drawnChannels (): BiosignalChannel[] {
        return resource.visibleChannels.filter(c => !c.variantOf)
    }

    function cancelTimer () {
        if (timer) {
            window.clearTimeout(timer)
            timer = 0
        }
    }

    /** Remove the survey. */
    function clear () {
        cancelTimer()
        generation++
        stale = false
        survey.amplitudeMode = options().amplitude
        survey.loading = false
        survey.range = null
        survey.rows = []
    }

    /**
     * Measure the range again, or once the read in flight ends if one does. Measures that arrive after the range was
     * cleared are dropped.
     */
    async function measure () {
        cancelTimer()
        if (!survey.range) {
            // With nothing measured, the mode is the one the next measuring will use.
            survey.amplitudeMode = options().amplitude
            return
        }
        if (inFlight) {
            // The read in flight is for what was there before, and its measures are not shown.
            generation++
            stale = true
            return
        }
        inFlight = true
        stale = false
        survey.loading = true
        const gen = ++generation
        const range = [...survey.range]
        try {
            const response = await resource.getAllSignals(range, { displaceable: false })
            if (gen !== generation || !survey.range) {
                return
            }
            if (!response) {
                Log.debug(`Signals for the survey range [${range[0]}, ${range[1]}] were not available.`, scope)
            }
            // The response holds every channel of the montage, or of the recording without one.
            const source = (resource.activeMontage?.channels ?? resource.channels) as unknown[]
            const opts = options()
            survey.amplitudeMode = opts.amplitude
            survey.rows = drawnChannels().map(chan => {
                const signal = response?.signals[source.indexOf(chan)]
                const measures = signal?.data.length && isSurveyed(chan)
                                 ? surveySignal(signal.data, signal.samplingRate, opts)
                                 : { amplitude: null, band: null, frequency: null }
                const shown = measures.amplitude === null ? null : amplitudeInChannelUnit(measures.amplitude, chan.unit)
                return {
                    amplitude: shown?.value ?? null,
                    band: measures.band,
                    baseline: chan.offset?.baseline ?? 0,
                    color: colorOf(chan),
                    frequency: measures.frequency,
                    label: chan.label,
                    unit: shown?.unit ?? '',
                }
            })
        } catch (e) {
            Log.error(`Measuring the survey range failed: ${(e as Error)?.message ?? e}.`, scope)
        } finally {
            inFlight = false
            if (gen === generation) {
                survey.loading = false
            }
            if (stale) {
                measure()
            }
        }
    }

    /**
     * Bring the rows' places and colours up to date with their channels, after the channel layout or the trace colours
     * changed and the channels did not.
     */
    function refreshRows () {
        const channels = drawnChannels()
        if (channels.length !== survey.rows.length) {
            measure()
            return
        }
        for (let i = 0; i < channels.length; i++) {
            survey.rows[i].baseline = channels[i].offset?.baseline ?? 0
            survey.rows[i].color = colorOf(channels[i])
        }
    }

    /**
     * Set the surveyed range, clamped to the recording, and measure it at once, or once the pointer has rested a moment
     * when the range is being dragged. The rows shown until then are marked as being measured again.
     * @param start - One end of the range in recording seconds.
     * @param end - The other end of the range in recording seconds; the two may come in either order.
     * @param when - When to measure the new range.
     */
    function setRange (start: number, end: number, when: 'now' | 'dragging' = 'now') {
        const total = resource.totalDuration
        const [a, b] = [start, end].sort((x, y) => x - y).map(t => Math.min(Math.max(t, 0), total))
        survey.range = [a, b]
        survey.loading = true
        if (when === 'now') {
            measure()
        } else {
            cancelTimer()
            timer = window.setTimeout(measure, DRAG_MEASURE_DELAY)
        }
    }

    return {
        survey,
        clearSurvey: clear,
        measureSurvey: measure,
        refreshSurveyRows: refreshRows,
        setSurveyRange: setRange,
    }
}
