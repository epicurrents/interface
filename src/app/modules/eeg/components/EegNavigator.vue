<template>
    <div data-component="eeg-navigator">
        <div class="time">
            <div class="cursor-time">
                <span v-if="timeValue.length > 3">{{ timeValue[3] }}:</span>
                <span v-if="timeValue.length > 2">{{ timeValue[2] }}:</span>
                <span class="seconds">{{ timeValue[1] }}</span>
                <span class="fraction">{{ timeValue[0] }}</span>
            </div>
            <div :class="[
                    'cursor-day',
                    { 'epicv-disabled': getDayNumber(0) === getDayNumber(RESOURCE.totalDuration) }
                ]"
            >
                {{ $t(`Day {d}`, { d: getDayNumber(cursorPos)}) }}
            </div>
        </div>
        <div class="timeline">
            <canvas ref="navigator"
                :height="canvasHeight"
                :width="canvasWidth"
                @dblclick="handleNavigatorDblClick"
            ></canvas>
            <canvas ref="viewbox"
                :height="canvasHeight"
                style="pointer-events: none;"
                :width="canvasWidth"
            ></canvas>
            <navigator-timeline
                :duration="RESOURCE.totalDuration"
                :relativeTime="relativeTime"
                :startTime="getTimeAtPosition(0)"
                :stepSize="timelineStepSize"
                :width="canvasWidth"
            />
        </div>
        <div :class="{
                controls: true,
                open: controlsOpen,
            }"
        >
            <div class="toggle">
                <app-icon
                    id="epicv-eeg-navigation-toggle"
                    name="ellipsis-vertical"
                    variant="regular"
                    @click="toggleControls"
                ></app-icon>
                <wa-tooltip
                    for="epicv-eeg-navigation-toggle"
                    placement="bottom"
                >
                    {{ controlsOpen ? $t('Hide controls') : $t('Show controls') }}
                </wa-tooltip>
            </div>
            <wa-button
                appearance="epicv"
                id="epicv-eeg-navigation-backward"
                @click="$emit('backward', 0)"
            >
                <app-icon name="chevrons-left" variant="regular"></app-icon>
            </wa-button>
            <wa-tooltip
                for="epicv-eeg-navigation-backward"
                placement="bottom"
            >
                {{ $t('Page backward') }}
            </wa-tooltip>
            <wa-button
                appearance="plain"
                id="epicv-eeg-navigation-backward-step"
                @click="$emit('backward', 1)"
            >
                <app-icon name="chevron-left" variant="light"></app-icon>
            </wa-button>
            <wa-tooltip
                for="epicv-eeg-navigation-backward-step"
                placement="bottom"
            >
                {{ $t('Step backward') }}
            </wa-tooltip>
            <wa-button
                appearance="plain"
                id="epicv-eeg-navigation-forward-step"
                @click="$emit('forward', 1)"
            >
                <app-icon name="chevron-right" variant="light"></app-icon>
            </wa-button>
            <wa-tooltip
                for="epicv-eeg-navigation-forward-step"
                placement="bottom"
            >
                {{ $t('Step forward') }}
            </wa-tooltip>
            <wa-button
                appearance="epicv"
                id="epicv-eeg-navigation-forward"
                @click="$emit('forward', 0)"
            >
                <app-icon name="chevrons-right" variant="regular"></app-icon>
            </wa-button>
            <wa-tooltip
                for="epicv-eeg-navigation-forward"
                placement="bottom"
            >
                {{ $t('Page forward') }}
            </wa-tooltip>
        </div>
    </div>
</template>

<script lang="ts">
/**
 * EEG navigator.
 */
import { defineComponent, reactive, Ref, ref, PropType } from "vue"
import { T } from "#i18n"
import { padTime, secondsToTimeString, settingsColorToRgba } from "@epicurrents/core/util"
import { timeSpanToPixels, timeToPixel } from "#util"
import { useEegContext } from "#app/modules/eeg"
import { eventGroupFocus, focusedEventIds } from "#app/views/biosignal/eventGroups"
import { useStore } from "vuex"
import { SettingsColor } from "@epicurrents/core/types"
import { HighlightContext } from "#types/plot"
import { SignalSelectionLimit } from "#types/interface"

// Child components
import NavigatorTimeline from './EegNavigatorTimeline.vue'

export default defineComponent({
    name: 'EegNavigator',
    components: {
        NavigatorTimeline,
    },
    props: {
        /** Whether the controls bar is open — owned by the parent to stay in sync with the
         *  trend controls and survive view switches. */
        controlsOpen: {
            type: Boolean,
            required: true,
        },
        cursorPos: {
            type: Number,
            required: true,
        },
        height: {
            type: Number,
            required: true,
        },
        selectionBound: {
            type: Object as PropType<SignalSelectionLimit | null>,
            default: null,
        },
        visibleRange: {
            type: Number,
            required: true,
        },
        width: {
            type: Number,
            required: true,
        },
    },
    setup () {
        const context = useEegContext(useStore(), 'EegNavigator')
        const highlights = ref([] as { color: SettingsColor, highlights: [number, number][], interval: number }[])
        const navigator = ref<HTMLCanvasElement>() as Ref<HTMLCanvasElement>
        const viewbox = ref<HTMLCanvasElement>() as Ref<HTMLCanvasElement>
        // The settings objects are deliberately not reactive, so the time mode is mirrored into a
        // local ref that the template and the drawing methods can depend on.
        const relativeTime = ref(context.SETTINGS.navigator.relativeTime)
        const timeValue = reactive([] as string[])
        const unsubscribe = ref(null as (() => void) | null)
        return {
            highlights,
            navigator,
            relativeTime,
            timeValue,
            viewbox,
            // Unsubscribers
            unsubscribe,
            ...context,
        }
    },
    computed: {
        canvasHeight (): number {
            return this.height - 30
        },
        /** Width available for the timeline in pixels. */
        canvasWidth (): number {
            return this.controlsOpen
                ? this.width - 290
                : this.width - 110
        },
        /** A reasonable step size for timeline ticks. */
        timelineStepSize (): number {
            const labelWidth = 50
            // Calculate maximum possible amount of labels that fit taking label spacing setting into account
            const desiredLabelSpacing = labelWidth*this.SETTINGS.timeline.labelSpacing
            const maxElements = Math.floor(this.width/desiredLabelSpacing)
            // Find the step that displays the most informational labels
            const stepSizes = [
                // Seconds
                1, 5, 10, 30,
                // Minutes
                60, 120, 300, 600, 900, 1800,
                // Hours
                3600, 7200, 10800, 21600, 43200,
                // Days
                86400,
            ]
            // Return the first value that fits
            for (const step of stepSizes) {
                if (this.RESOURCE.totalDuration/step < maxElements) {
                    return step
                }
            }
            // No reasonable step value found
            return 0
        },
    },
    watch: {
        controlsOpen () {
            this.$nextTick(() => this.drawNavigator())
        },
        cursorPos () {
            this.parseCursorTime()
        },
        height () {
            this.$nextTick(() => {
                this.drawNavigator()
            })
        },
        relativeTime () {
            this.parseCursorTime()
            this.drawNavigator()
        },
        selectionBound () {
            this.drawNavigator()
        },
        visibleRange () {
            // Only the viewbox width depends on visibleRange — no need to redraw the main canvas.
            this.drawViewbox()
        },
        width () {
            this.$nextTick(() => {
                // updateHighlights resamples the rejection curve to the new canvas
                // width, then calls drawNavigator internally.
                this.updateHighlights()
            })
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
        /**
         * Draw the navigator.
         */
        drawNavigator () {
            const navWidth = this.navigator.width
            const context = this.navigator.getContext('2d')
            if (!context) {
                return
            }
            const durWidth = navWidth/this.RESOURCE.totalDuration
            const contentHeight = this.canvasHeight - 2 // Leave space for progress bar.
            // Clear previous content
            context.clearRect(0, 0, this.canvasWidth, this.canvasHeight)
            // Draw borders
            context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.borderColor)
            context.fillRect(0, 0, this.canvasWidth, 1)
            context.fillRect(0, this.canvasHeight - 1, this.canvasWidth, 1)
            context.fillRect(0, 0, 1, this.canvasHeight)
            context.fillRect(this.canvasWidth - 1, 0, 1, this.canvasHeight)
            // Draw timeline ticks if a tick value was found.
            // (Note: A step size of 0 will result in an infinite loop if it's not checked for!)
            if (this.timelineStepSize) {
                const startTime = this.getTimeAtPosition(0)
                const startPos = (this.timelineStepSize - startTime%this.timelineStepSize)
                context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.tickColor)
                for (let i=startPos; i<this.RESOURCE.totalDuration; i+=this.timelineStepSize) {
                    const xPos = timeToPixel(i, durWidth)
                    context.fillRect(xPos, 0, 1, this.canvasHeight)
                }
            }
            // Draw channel highlights
            for (const hlCtx of this.highlights) {
                const padStart = 0.5*hlCtx.interval
                const padEnd = 1.5*hlCtx.interval
                if (hlCtx.highlights.length) {
                    context.strokeStyle = settingsColorToRgba(hlCtx.color as SettingsColor)
                    context.beginPath()
                    const startPoint = Math.max(hlCtx.highlights[0][0] - padStart, 0)
                    context.moveTo(startPoint*durWidth, contentHeight)
                    let lastPoint = startPoint
                    let bestValue = hlCtx.highlights[0][1]
                    for (const hl of hlCtx.highlights) {
                        if (hl[0] >= lastPoint + padStart + padEnd) {
                            context.lineTo((lastPoint + padEnd)*durWidth, contentHeight)
                            context.stroke()
                            context.fillStyle = settingsColorToRgba(hlCtx.color as SettingsColor, 0.5)
                            context.fill()
                            context.beginPath()
                            context.moveTo((hl[0] - padStart)*durWidth, contentHeight)
                            bestValue = hl[1]
                        }
                        context.lineTo((hl[0] + 0.5*hlCtx.interval)*durWidth, (0.9 - hl[1])*contentHeight)
                        lastPoint = hl[0]
                        if (bestValue < hl[1]) {
                            bestValue = hl[1]
                        }
                    }
                    const endPoint = Math.min(
                        hlCtx.highlights[hlCtx.highlights.length - 1][0] + padEnd,
                        this.RESOURCE.totalDuration
                    )
                    context.lineTo(endPoint*durWidth, contentHeight)
                    context.stroke()
                    context.fillStyle = settingsColorToRgba(hlCtx.color as SettingsColor, 0.5)
                    context.fill()
                }
            }
            // Draw events
            // Pre-compute color lookups to avoid O(classes × events) inner-loop cost.
            const colorByClass = new Map<string, string>()
            for (const [name, evtClass] of Object.entries(this.SETTINGS.annotations.classes)) {
                colorByClass.set(name, settingsColorToRgba(evtClass.color as SettingsColor))
            }
            const colorByIdPrefix = Object.entries(this.SETTINGS.annotations.typeColors)
                .map(([id, color]) => [id, settingsColorToRgba(color as SettingsColor)] as const)
            const defaultEvtColor = settingsColorToRgba(this.SETTINGS.navigator.annotationColor)
            // The finding group the reader points at, drawn the full height of the strip over whatever shares a pixel,
            // so its members stand out wherever they are in the recording.
            const focused = focusedEventIds(this.RESOURCE.visibleEvents)
            // Pixel map: x-pixel → row → color.  row = -1 means full-height instant event.
            // Deduplicates events that collapse to the same canvas pixel.
            const pixelMap = new Map<number, Map<number, string>>()
            // Height of a single event row in pixels.
            const rowHeight = 3
            // Row end-time tracker for O(n×r) overlap assignment instead of O(n²).
            const rowEnds = [] as number[]
            for (const event of this.RESOURCE.visibleEvents) {
                const evtColor = colorByClass.get(event.class)
                    ?? colorByIdPrefix.find(([id]) => event.id?.startsWith(id))?.[1]
                    ?? defaultEvtColor
                const { x: xPos, width: xWidth } = timeSpanToPixels(event.start, event.duration, durWidth)
                if (focused.has(event.id)) {
                    // Two pixels at least, so a member that is already a full-height instant still widens.
                    for (let x = xPos; x < xPos + Math.max(xWidth, 2); x++) {
                        const col = pixelMap.get(x) ?? new Map<number, string>()
                        col.set(-1, evtColor)
                        pixelMap.set(x, col)
                    }
                    continue
                }
                if (!event.duration) {
                    // Instant event: full-height marker, no row stacking.
                    const col = pixelMap.get(xPos) ?? new Map<number, string>()
                    if (!col.has(-1)) {
                        col.set(-1, evtColor)
                    }
                    pixelMap.set(xPos, col)
                    continue
                }
                // Find first row whose last event has already ended.
                let row = 0
                while (row < rowEnds.length && rowEnds[row] > event.start) {
                    row++
                }
                rowEnds[row] = event.start + event.duration
                // Claim pixels for this event; first claimant per (x, row) wins.
                const xEnd = xPos + xWidth
                for (let x = xPos; x < xEnd; x++) {
                    const col = pixelMap.get(x) ?? new Map<number, string>()
                    if (!col.has(row)) {
                        col.set(row, evtColor)
                    }
                    pixelMap.set(x, col)
                }
            }
            // Single drawing pass over the pixel map.
            for (const [x, rows] of pixelMap) {
                for (const [row, color] of rows) {
                    context.fillStyle = color
                    if (row === -1) {
                        context.fillRect(x, 0, 1, this.canvasHeight)
                    } else {
                        context.fillRect(x, row*rowHeight, 1, rowHeight)
                    }
                }
            }
            // Draw possible selection bound marker.
            if (this.selectionBound) {
                context.fillStyle = settingsColorToRgba(this.SETTINGS.selectionBound.color)
                context.fillRect(timeToPixel(this.selectionBound.position, durWidth), 0, 1, this.canvasHeight)
            }
            // Draw loading progress bar. With the rolling-window cache (PSG-class recordings), the
            // cached range can start at non-zero recording time and slide forward as the view moves.
            // Always draw at the actual `signalCacheStatus[0]` offset so the bar reflects the
            // currently-cached window. For full-cache recordings `signalCacheStatus[0]` stays at 0
            // and the bar grows from x=0 as before.
            const loadedStart = this.RESOURCE.signalCacheStatus[0]
            const loadedLen = this.RESOURCE.signalCacheStatus[1] - loadedStart
            const loaded = timeSpanToPixels(loadedStart, loadedLen, durWidth)
            context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.loadedColor)
            context.fillRect(loaded.x, contentHeight, loaded.width, 2)
            // Draw cached progress bar
            if (this.RESOURCE.activeMontage?.cacheStatus) {
                const cacheLen = this.RESOURCE.activeMontage?.cacheStatus.end
                                 - this.RESOURCE.activeMontage?.cacheStatus.start
                context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.cachedColor)
                context.fillRect(0, contentHeight, timeSpanToPixels(0, cacheLen, durWidth).width, 2)
            }
            // Clear everything from interruptions and fill with the proper color.
            for (const {start, duration} of this.RESOURCE.getInterruptions()) {
                const { x: xPos, width: xLen } = timeSpanToPixels(start, duration, durWidth)
                context.clearRect(xPos, 0, xLen, this.navigator.height)
                context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.interruptionColor)
                context.fillRect(xPos, 0, xLen, this.navigator.height)
            }
            // Mask the span beyond the trusted-navigation frontier: on a discontinuous recording
            // without a complete interruption table the timing of unexplored positions is unknown,
            // and navigation is clamped to the boundary — the overlay shows why. Browsing forward
            // at the boundary pushes it onward.
            const exploredEnd = this.RESOURCE.exploredEnd
            if (exploredEnd >= 0 && exploredEnd < this.RESOURCE.totalDuration) {
                const xPos = timeToPixel(exploredEnd, durWidth)
                context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.offLimitsColor)
                context.fillRect(xPos, 0, this.navigator.width - xPos, this.navigator.height)
            }
            // Viewbox is drawn on a separate overlay canvas via drawViewbox().
            this.drawViewbox()
        },
        /**
         * Draw the view-position marker on its own overlay canvas. Light enough to repaint on every
         * scroll without re-rendering the heavy `drawNavigator` content.
         */
        drawViewbox () {
            const canvas = this.viewbox
            if (!canvas) {
                return
            }
            const context = canvas.getContext('2d')
            if (!context) {
                return
            }
            context.clearRect(0, 0, this.canvasWidth, this.canvasHeight)
            const totalDuration = this.RESOURCE.totalDuration
            if (!totalDuration) {
                return
            }
            const durWidth = canvas.width/totalDuration
            const viewStart = this.RESOURCE.viewStart
            const viewLen = Math.min(this.visibleRange, totalDuration - viewStart)
            if (viewLen <= 0) {
                return
            }
            const view = timeSpanToPixels(viewStart, viewLen, durWidth)
            context.fillStyle = settingsColorToRgba(this.SETTINGS.navigator.viewBoxColor)
            context.fillRect(view.x, 1, view.width, this.canvasHeight)
        },
        /**
         * Get the time to display for a `position` given as seconds from the recording start.
         * Returns the position unchanged in relative-time mode, and the recording's wall-clock
         * time of day at that position otherwise.
         */
        getTimeAtPosition (position: number) {
            if (this.relativeTime) {
                return position
            }
            const startSeconds = this.RESOURCE.startTime ? + this.RESOURCE.startTime.getHours()*60*60
                                                            + this.RESOURCE.startTime.getMinutes()*60
                                                            + this.RESOURCE.startTime.getSeconds()
                                                          : 0
            return startSeconds + position
        },
        /**
         * Get the relative day number (starting from one) at given time.
         * @param time - Timestamp as seconds from recording start.
         */
        getDayNumber (time: number) {
            return this.RESOURCE.getAbsoluteTimeAt(time).day
        },
        /**
         * Handle double-click on the navigator canvas.
         */
        handleNavigatorDblClick (event: MouseEvent) {
            const xPos = event.x - this.navigator.getBoundingClientRect().left
            const recPos = this.RESOURCE.totalDuration*xPos/this.navigator.width
            this.$emit('navigation', recPos)
        },
        montageChanged () {
            this.RESOURCE.activeMontage?.onPropertyChange('highlights', this.updateHighlights, this.ID)
            this.updateHighlights()
        },
        /**
         * Format the cursor read-out into `timeValue`. Relative time is rendered at millisecond
         * precision, absolute time at tenths of a second.
         */
        parseCursorTime () {
            const relative = this.relativeTime
            let time = [] as string[]
            const timeParts = secondsToTimeString(
                                    Math.floor(relative ? this.cursorPos : this.getTimeAtPosition(this.cursorPos)),
                                    true
                                ) as number[]
            if (!relative) {
                // Add hours with possible padding zero if we use absolute time.
                time.push(padTime(timeParts[1]))
            } else if (timeParts[1]) {
                // Only add hours to relative time if they are larger than 0.
                time.push(timeParts[1].toString())
            }
            time.unshift(padTime(timeParts[2]))
            if (relative) {
                time.unshift(padTime(timeParts[3]))
            }
            let fraction = relative ? '.' : `${padTime(timeParts[3])}.`
            // Use greater precision for relative time.
            const fractionDigits = relative ? 3 : 1
            fraction += this.cursorPos.toFixed(fractionDigits).split('.')[1]
            this.timeValue.splice(0)
            this.timeValue.push(fraction, ...time)
        },
        relativeTimeChanged () {
            this.relativeTime = this.SETTINGS.navigator.relativeTime
        },
        toggleControls () {
            this.$emit('toggle-controls', !this.controlsOpen)
        },
        updateHighlights () {
            this.highlights.splice(0)
            const montage = this.RESOURCE.activeMontage
            if (!montage) {
                this.drawNavigator()
                return
            }
            const totalChannels = montage.channels.length
            const totalDuration = this.RESOURCE.totalDuration
            if (!totalChannels || !totalDuration) {
                this.drawNavigator()
                return
            }
            // Adaptive sample interval: target ~1 sample per navigator pixel.
            // Minimum 1 s gives sub-second resolution on short recordings while
            // the adaptive formula keeps sample counts reasonable on long ones.
            const SAMPLE_INTERVAL = Math.max(1, Math.round(totalDuration / this.canvasWidth))
            const nSamples = Math.ceil(totalDuration / SAMPLE_INTERVAL)
            for (const [_source, ctx] of Object.entries(montage.highlights) as [string, HighlightContext][]) {
                if (!ctx.visible || !ctx.plotDisplay || !ctx.highlights.length) {
                    continue
                }
                // Weighted fraction per sample: each highlight contributes
                // (channels in highlight) × (overlap / sample length) / totalChannels.
                // centroidMap accumulates Σ(overlap_midpoint × contribution) so that
                // the reported time position is the true centre-of-mass of the highlights
                // within each sample rather than the geometric sample centre.
                const weightMap   = new Float32Array(nSamples)
                const centroidMap = new Float64Array(nSamples)
                for (const hl of ctx.highlights) {
                    if (!hl.visible) {
                        continue
                    }
                    const nChan = hl.channels.length || totalChannels
                    const startIdx = Math.floor(hl.start / SAMPLE_INTERVAL)
                    const endIdx = Math.min(Math.ceil(hl.end / SAMPLE_INTERVAL), nSamples)
                    for (let i = startIdx; i < endIdx; i++) {
                        const sampleStart = i * SAMPLE_INTERVAL
                        const sampleEnd   = sampleStart + SAMPLE_INTERVAL
                        const overlapStart = Math.max(hl.start, sampleStart)
                        const overlapEnd   = Math.min(hl.end,   sampleEnd)
                        const overlap = overlapEnd - overlapStart
                        if (overlap > 0) {
                            const contribution = nChan * (overlap / SAMPLE_INTERVAL) / totalChannels
                            weightMap[i]   += contribution
                            centroidMap[i] += ((overlapStart + overlapEnd) / 2) * contribution
                        }
                    }
                }
                // Convert to [time_offset, fraction] pairs using the weighted centroid
                // as the position so narrow highlights appear at their true timestamp.
                const series: [number, number][] = []
                for (let i = 0; i < nSamples; i++) {
                    if (weightMap[i] > 0) {
                        series.push([centroidMap[i] / weightMap[i], Math.min(weightMap[i], 1)])
                    }
                }
                if (series.length > 0) {
                    this.highlights.push({
                        color: ctx.plotDisplay.color,
                        highlights: series,
                        interval: SAMPLE_INTERVAL,
                    })
                }
            }
            this.drawNavigator()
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
        // Add property update handlers
        this.RESOURCE.onPropertyChange('activeMontage', this.montageChanged, this.ID)
        this.RESOURCE.onPropertyChange(['annotationSets', 'events'], this.drawNavigator, this.ID)
        this.$watch(() => [eventGroupFocus.active, eventGroupFocus.hovered], this.drawNavigator)
        this.RESOURCE.onPropertyChange('exploredEnd', this.drawNavigator, this.ID)
        this.RESOURCE.onPropertyChange('interruptions', this.drawNavigator, this.ID)
        // View-position changes only repaint the lightweight viewbox overlay layer (separate
        // canvas) so scrolling doesn't trigger the full navigator redraw.
        this.RESOURCE.onPropertyChange('displayViewStart', this.drawViewbox, this.ID)
        this.RESOURCE.onPropertyChange('signalCacheStatus', this.drawNavigator, this.ID)
        this.RESOURCE.activeMontage?.onPropertyChange('highlights', this.updateHighlights, this.ID)
        this.addPropertyChangeHandler('eeg.navigator.relativeTime', this.relativeTimeChanged)
        // Trigger element resize in parent component once this component is done loading
        this.$emit('loaded')
        // Trigger first navigator draw
        this.$nextTick(() =>  {
            this.parseCursorTime()
            this.drawNavigator()
        })
    },
    beforeUnmount () {
        // Remove property update handlers
        this.removePropertyChangeHandlers()
        this.RESOURCE.removeAllEventListeners(this.ID)
        this.RESOURCE.activeMontage?.removeAllEventListeners(this.ID)
        this.$store.state.SERVICES.get('ONNX')?.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
[data-component="eeg-navigator"] {
    display: flex;
    position: relative;
    width: 100%;
    height: 100%;
}
    .time {
        display: flex;
        flex-direction: column-reverse;
        flex: 0 0 80px;
        height: 100%;
        padding-bottom: 17px;
    }
        .cursor-day {
            padding: 0.125rem 0.5rem;
            font-size: 0.9rem;
            text-align: right;
        }
        .cursor-time {
            line-height: 0.75rem;
            padding: 0.125rem 0.5rem;
            text-align: right;
        }
        .cursor-time > span {
            /* Pseudo-monospace */
            display: inline-block;
            width: 1.35rem;
        }

        .cursor-time > span.seconds {
            width: 1.2rem;
        }
        .cursor-time > span.fraction {
            width: 100%;
            font-size: 0.7em;
        }
.timeline {
    flex: 1 1 auto;
    padding-top: 10px;
    position: relative;
}
    /* Stack the viewbox layer over the main navigator canvas so view-position scrolls only
       repaint the lightweight overlay (same pattern as EmgNavigator). */
    .timeline > canvas + canvas {
        position: absolute;
        top: 10px;
        left: 0;
    }
.controls {
    bottom: 20px;
    display: flex;
    flex: 0 0 20px;
    height: 45px;
    max-width: 200px;
    overflow: hidden;
    position: absolute;
    right: 0;
}
    .controls:not(.open) > *:not(.toggle) {
        display: none;
    }
    .controls.open {
        flex: 0 0 200px;
        overflow: visible;
    }
    .controls > .toggle {
        flex: 0 0 20px;
        height: 45px;
        font-size: 1.25rem;
        line-height: 48px;
        padding: 0 0.75rem 0 0;
        position: relative;
        left: -10px;
        text-align: center;
        cursor: pointer;
        overflow: hidden;
    }
    .controls > wa-button {
        flex: 0 0 calc(25% - 5px);
        font-size: 1.25rem;
        height: 45px;
        line-height: 45px;
        margin-right: 5px;
        min-width: calc(25% - 5px);
        padding: 0;
        position: relative;
        top: -2px;
    }
        .controls > wa-button::part(base) {
            height: 42px;
            line-height: 42px;
            width: calc(25% - 5px);
        }
        .controls > wa-button wa-icon {
            color: var(--epicv-text-emphasis);
        }
    .controls > wa-button[appearance=plain] {
        flex: 0 0 calc(20% - 5px);
        min-width: calc(20% - 5px);
        font-size: 1rem;
        height: 32px;
    }
        .controls > wa-button[appearance=plain]::part(base) {
            height: 32px;
            width: calc(20% - 5px);
        }
</style>
