<template>
    <div data-component="survey-results" :class="{ 'loading': loading }">
        <!-- Laid out as a row, each control over the column it governs. -->
        <div class="header">
            <span class="amplitude">
                <button v-if="offPage"
                    class="locate"
                    :title="$t('Show the surveyed range')"
                    @click="$emit('show-range')"
                >{{ $t('Show') }}</button>
                <button class="mode"
                    :title="$t('Switch between peak-to-peak and RMS amplitude')"
                    @click="$emit('toggle-mode')"
                >{{ amplitudeMode === 'rms' ? $t('RMS') : $t('p-p') }}</button>
            </span>
            <span class="frequency">
                <button class="scope"
                    :title="$t('Switch between the drawn range and the whole visible page')"
                    @click="$emit('toggle-scope')"
                >{{ scope === 'page' ? $t('Page') : $t('Range') }}</button>
            </span>
        </div>
        <div v-if="!rows.length && !loading && scope === 'range'" class="hint">
            {{ $t('Drag across the plot to measure every channel over that range.') }}
        </div>
        <div v-for="(row, idx) of rows" :key="`survey-row-${idx}`"
            class="row"
            :style="[
                `top: calc(${(1 - row.baseline)*100}% - ${labelOffset}px)`,
                row.color ? `color: ${row.color}` : '',
            ].join(';')"
            :title="row.label"
        >
            <span :class="['amplitude', { 'marked': isMarked(row) }]">{{ formatAmplitude(row) }}</span>
            <span v-if="row.frequency === null && row.band"
                class="frequency band"
                :title="$t('{band}, {excess} × the background power', {
                    band: $t(row.band.name, {}, true),
                    excess: row.band.excess.toFixed(1),
                })"
            >{{ row.band.symbol }}</span>
            <span v-else class="frequency">{{ formatFrequency(row) }}</span>
        </div>
    </div>
</template>

<script lang="ts">
/**
 * The channel survey's measures, one row level with each drawn channel and in its trace's colour, in a column at the
 * right end of the plot. The column shows the measures of the last range or page measured, dimmed while a newer one is
 * being measured, and a hint before a range is drawn. A channel with no rhythm standing out shows the band holding the
 * most power over its falling background instead of a frequency, and an amplitude that compares to the limit as the
 * mark asks is shown in bold.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { defineComponent, type PropType } from 'vue'
import { T } from '#i18n'
import {
    isAmplitudeMarked,
    type SurveyAmplitudeMark,
    type SurveyAmplitudeMode,
} from '#app/views/biosignal/channelSurvey'
import type { SurveyRow } from '#app/views/biosignal/useChannelSurvey'

/** What a measure that could not be taken is shown as. */
const NO_VALUE = '–'

/** An amplitude rounded as it is shown: to one decimal below 10, else to a whole number. */
const shownAmplitude = (amplitude: number) => Math.abs(amplitude) < 10
                                            ? Math.round(amplitude*10)/10
                                            : Math.round(amplitude)

export default defineComponent({
    name: 'SurveyResults',
    props: {
        /** How an amplitude is compared to `amplitudeLimit` to show it in bold. */
        amplitudeMark: {
            type: String as PropType<SurveyAmplitudeMark>,
            default: 'off',
        },
        /** The limit an amplitude is compared to, in microvolts. */
        amplitudeLimit: {
            type: Number,
            default: 0,
        },
        amplitudeMode: {
            type: String as PropType<SurveyAmplitudeMode>,
            required: true,
        },
        /** How far above its channel's baseline a row starts, in pixels; the label column places its labels so. */
        labelOffset: {
            type: Number,
            default: 12,
        },
        loading: {
            type: Boolean,
            default: false,
        },
        /** Whether none of the surveyed range is on the drawn page. */
        offPage: {
            type: Boolean,
            default: false,
        },
        rows: {
            type: Array as PropType<SurveyRow[]>,
            required: true,
        },
        /** What is measured: a range drawn with the survey tool, or the visible page. */
        scope: {
            type: String as PropType<'page' | 'range'>,
            default: 'range',
        },
        width: {
            type: Number,
            required: true,
        },
    },
    emits: ['show-range', 'toggle-mode', 'toggle-scope'],
    computed: {
        componentWidth (): string {
            return `${this.width}px`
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
        formatAmplitude (row: SurveyRow) {
            if (row.amplitude === null) {
                return NO_VALUE
            }
            const value = shownAmplitude(row.amplitude).toFixed(Math.abs(row.amplitude) < 10 ? 1 : 0)
            return this.$t('{value} {unit}', { value, unit: row.unit })
        },
        formatFrequency (row: SurveyRow) {
            if (row.frequency === null) {
                return NO_VALUE
            }
            return this.$t('{value} Hz', { value: row.frequency.toFixed(0) })
        },
        /** Whether the row's amplitude, as shown, compares to the limit as the mark asks. */
        isMarked (row: SurveyRow) {
            const amplitude = row.amplitude === null ? null : shownAmplitude(row.amplitude)
            return isAmplitudeMarked(amplitude, row.unit, this.amplitudeMark, this.amplitudeLimit)
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
})
</script>

<style scoped>
/* At the right end of the plot, opaque, so that where it lies over the plot it hides the traces and grid under it. */
[data-component="survey-results"] {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: v-bind(componentWidth);
    background-color: var(--epicv-background);
    border-left: 1px solid var(--epicv-border);
    box-sizing: border-box;
    z-index: 2;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    transition: opacity ease 0.15s;
}
[data-component="survey-results"].loading .row {
    opacity: 0.5;
}
    /* Kept within the plot's top padding, above the first channel's row. */
    .header {
        position: absolute;
        top: 2px;
        left: 0;
        right: 0;
        display: flex;
        z-index: 2;
    }
    .header > span {
        display: flex;
        gap: 0.25rem;
        justify-content: flex-end;
        padding: 0 0.35rem;
    }
    .header button {
        background: var(--epicv-background);
        border: none;
        border-radius: 3px;
        color: var(--wa-color-brand-on-quiet);
        cursor: pointer;
        font: inherit;
        font-size: 0.7rem;
        height: 16px;
        line-height: 14px;
        padding: 0 0.3rem;
    }
    /* The last label's end, not its button's, lines up with the values below. */
    .header button:last-child {
        margin-right: -0.3rem;
    }
    .header button:hover {
        background: var(--epicv-background-hover);
    }
    .hint {
        position: absolute;
        top: 50%;
        left: 0;
        right: 0;
        transform: translateY(-50%);
        opacity: 0.7;
        padding: 0 0.75rem;
        text-align: center;
        white-space: normal;
    }
    .row {
        position: absolute;
        left: 0;
        right: 0;
        display: flex;
        height: 24px;
        line-height: 24px;
        white-space: nowrap;
        z-index: 1;
    }
    .row > span {
        overflow: hidden;
        padding: 0 0.35rem;
        text-align: right;
    }
    /* The cells take the widths and padding of a row's, so each control lines up with the values below it. */
    .header > .amplitude,
    .row > .amplitude {
        flex: 1 1 auto;
    }
    /* Wide enough for a whole-hertz frequency such as `30 Hz`, leaving the rest of the row to the amplitude. */
    .header > .frequency,
    .row > .frequency {
        flex: 0 0 3.75rem;
        padding-right: calc(0.35rem + var(--wa-space-xs));
    }
    /* An amplitude that compares to the limit as the mark asks. */
    .row > .marked {
        font-weight: bold;
    }
    /* The band most above the background, shown where no rhythm stands out; set apart from a frequency. */
    .row > .band {
        font-style: italic;
    }
</style>
