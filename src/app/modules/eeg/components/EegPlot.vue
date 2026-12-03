<template>
    <div data-component="eeg-plot" ref="wrapper">
        <!--
            `.prevent` is load-bearing where it appears: a touch move scrolls the page instead of
            reaching the plot unless the default is stopped, which breaks channel selection, and the
            right mouse button cannot drag while the context menu opens on it.
        -->
        <div ref="plot" class="plot"
            @pointerdown.prevent="handlePointerdown"
            @pointermove.prevent="handleTouchmove"
            @pointerup="handlePointerleave"
            @touchend="handleTouchend"
            @touchstart.prevent="handleTouchstart"
            @wheel="handleWheelEvent"
            @contextmenu.prevent="null"
        ></div>
        <!-- The plot borders, drawn over the plot so they take no room from the canvas the grid is aligned with. -->
        <div ref="frame" class="frame"></div>
    </div>
</template>

<script lang="ts">
/**
 * EEG recording plot.
 */
import { defineComponent, PropType, reactive, Ref, ref, shallowRef, toRaw } from "vue"
import { T } from "#i18n"
import type {
    BiosignalCascadeMontage,
    BiosignalChannel,
    MontageChannel,
    SignalCachePart,
} from "@epicurrents/core/types"
import { Log } from "scoped-event-log"
import { useStore } from "vuex"
import { settingsColorToRgba, shouldDisplayChannel } from "@epicurrents/core/util"
import { NUMERIC_ERROR_VALUE } from "@epicurrents/core/util"
import { PointerInteraction } from "#types/interface"
import { presentedSensitivity, useEegContext } from "#app/modules/eeg"
import { EegNavigationKey } from "../types"
import {
    NO_POINTER_BUTTON_DOWN,
    WEBGL_PLOT_LOST_EVENT,
    modulePlotRenderer,
    resolveDisplayPolarity,
    steppedSensitivity,
    traceColumnsFor,
    traceRange,
    traceWidthFor,
} from "#util"
import type {
    OverlayPointerEventMeta,
    PointerEventOverlay,
} from "#app/overlays/PointerEventOverlay.vue"
import { PlotColor, PlotTrace } from "#components"
import type {
    BiosignalPlot,
    BiosignalPlotColor,
    BiosignalPlotConfig,
    BiosignalTraceColorSegment,
} from "#types/plot"

// Keydown timeout and interval type
type KeydownTimer = {
    [K in EegNavigationKey]: number
}

const DOUBLE_CLICK_THRESHOLD = 250
/**
 * Fraction the context (non-focused) trace colour is blended toward white in centered
 * epoch mode (0 = full colour, 1 = background). Under the plot's multiplicative blend
 * this dims the flanking trace toward the background regardless of its colour.
 */
const EPOCH_CONTEXT_FADE = 0.8
const SWIPE_RANGE_THRESHOLD = 100
const SWIPE_TIME_THRESHOLD = 500
const WHEEL_TRIGGER_THRESHOLD = 150

export default defineComponent({
    name: 'EegPlot',
    props: {
        dimensions: {
            type: Array as PropType<number[]>,
            required: true,
        },
        /**
         * Absolute `[start, end]` time range of the focused epoch in centered epoch mode,
         * or null when centered display is inactive. Drives the context fade.
         */
        epochFocus: {
            type: Array as PropType<number[] | null>,
            default: null,
        },
        /** Whether a drag that starts between channels selects a global span, as one with Shift held always does. */
        globalDrag: {
            type: Boolean,
            default: false,
        },
        overlay: {
            type: Object as PropType<PointerEventOverlay>,
            required: true,
        },
        secPerPage: {
            type: Number,
            default: 0,
        },
        pxPerSecond: {
            type: Number,
            default: 0,
        },
        viewRange: {
            type: Number,
            required: true,
        },
        visibleRange: {
            type: Number,
            required: true,
        },
    },
    setup () {
        const store = useStore()
        const canvas = ref<HTMLCanvasElement>() as Ref<HTMLCanvasElement>
        const clickCountResetTimer = 0
        const consecutiveClickCount = ref(0)
        const delayedRefresh = ref(0)
        const destroyed = ref(false)
        const downSampleFactor = ref(1)
        const keydownIntervals = reactive<KeydownTimer>({
            ArrowLeft: 0,
            ArrowRight: 0,
            PageDown: 0,
            PageUp: 0,
        })
        const keydownTimeouts = reactive<KeydownTimer>({
            ArrowLeft: 0,
            ArrowRight: 0,
            PageDown: 0,
            PageUp: 0,
        })
        const lastWidth = ref(0)
        const lastHeight = ref(0)
        const newSignalData = ref(false)
        const nextAnimationFrame = ref(0)
        const plot = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const plotRefreshResolve = ref(null as ((value: boolean) => void) | null)
        const pointerButton = ref(NUMERIC_ERROR_VALUE)
        const pointerDragRange = ref([NUMERIC_ERROR_VALUE, NUMERIC_ERROR_VALUE])
        const pointerEventHandlers = {
            drag: []
        } as { [operation in PointerInteraction]: ((event?: PointerEvent) => void)[] }
        const start = ref({
            /** Active pointer down event. */
            pointer: null as PointerEvent | null,
            /** Active touch start event. */
            touch: null as TouchEvent | null,
        })
        const signalPlot = ref<BiosignalPlot | null>(null)
        // The channels the traces were made from, copied. A montage that rebuilds its channels fills its list with new
        // channel objects, which tells the plot its traces no longer match.
        const tracedChannels = shallowRef<readonly unknown[]>([])
        const updateOnViewRange = ref(false)
        const updatingPlot = ref(false)
        const visibleChannels = ref(0)
        const wheelDelta = ref(0)
        const frame = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const wrapper = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        return {
            canvas,
            clickCountResetTimer,
            consecutiveClickCount,
            delayedRefresh,
            /** Set to true before component gets destroyed. */
            destroyed,
            /** Draw one datapoint per downSampleFactor. */
            downSampleFactor,
            keydownIntervals,
            keydownTimeouts,
            lastHeight,
            lastWidth,
            /** Is there new signal data to draw. */
            newSignalData,
            /** Number of the next requested animation frame. */
            nextAnimationFrame,
            pointerButton,
            pointerDragRange,
            pointerEventHandlers,
            /** The plot canvas element. */
            plot,
            /**
             * A resolve method of a promise to be called the next
             * time the plot is refreshed.
             */
            plotRefreshResolve,
            /** Currently active pointer down and/or touch start events. */
            start,
            signalPlot,
            tracedChannels,
            /**
             * Operations relying on DOM element dimensions seem very
             * prone to race conditions, so check and postpone plot
             * construction if viewRange has not updated yet.
             */
            updateOnViewRange,
            updatingPlot,
            visibleChannels,
            /** How much the pointer wheel has rotated since last triggered event. */
            wheelDelta,
            /** Element the plot borders are drawn on, over the plot. */
            frame,
            /** Wrapping element around the plot container. */
            wrapper,
            // Scope properties
            ...useEegContext(store),
        }
    },
    watch: {
        dimensions () {
            // A width change must resize the plot here too: on a page of fixed seconds it changes the pixels per
            // second but not the view range, so the view range watcher, which resizes otherwise, never runs.
            if (this.dimensions[0] !== this.lastWidth || this.dimensions[1] !== this.lastHeight) {
                this.resize()
            }
            // Trace heights are "cheap" to update, so do that on every height change.
            if (this.dimensions[1] !== this.lastHeight) {
                this.updateTraceHeights()
            }
            this.lastHeight = this.dimensions[1]
            this.lastWidth = this.dimensions[0]
        },
        pxPerSecond () {
            this.drawPlot()
        },
        viewRange () {
            if (this.updateOnViewRange) {
                this.updateOnViewRange = false
                this.drawPlot()
            }
            this.resize()
            // When the window is resized very quickly or abruptly, the last change may not trigger this method, so
            // check one more time after a slight delay (250 ms seems about okay).
            if (this.delayedRefresh) {
                window.clearTimeout(this.delayedRefresh)
            }
            this.delayedRefresh = window.setTimeout(() => {
                this.updateTraces()
            }, 250)
        },
    },
    computed: {
        pointerDragThreshold (): number {
            // Require at least 5 mm (~0.2 inches) of pointer movement to register a drag event
            return this.$store.state.INTERFACE.app.screenPPI/5
        },
        /** X-axis range in number of datapoints. */
        xAxisRange (): number {
            return Math.floor((this.viewRange)*this.RESOURCE.maxSamplingRate)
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
        addPointerEventHandler (operation: PointerInteraction, handler: (event?: PointerEvent) => void) {
            this.pointerEventHandlers[operation].push(handler)
        },
        /**
         * Extra time in seconds to request past the view end: one sample period of the slowest
         * visible channel. A half-open view holds no datapoint at its end, so a line can only be
         * drawn to the right edge by reading one datapoint beyond it — imperceptible at EEG rates,
         * but a low-rate channel (e.g. a 1 Hz trend) would otherwise stop up to a whole period
         * short. The surplus falls outside the view and is dropped by the trace's own allocation.
         * Zero when no visible channel has a rate. Resolved per call rather than cached, since the
         * visible channel set changes with the active montage.
         */
        edgePadding (): number {
            const channels = this.RESOURCE.activeMontage?.channels || this.RESOURCE.channels
            const useRaw = !this.RESOURCE.activeMontage
            let minRate = 0
            for (const chan of channels as BiosignalChannel[]) {
                if (!shouldDisplayChannel(chan, useRaw, this.SETTINGS)) {
                    continue
                }
                if (chan.samplingRate > 0 && (!minRate || chan.samplingRate < minRate)) {
                    minRate = chan.samplingRate
                }
            }
            return minRate ? 1/minRate : 0
        },
        /**
         * Add (or reset) all visible plot traces.
         */
        /**
         * Redraw the whole plot. Bound to the settings that change how traces are rasterised.
         */
        reloadPlot () {
            if (!this.signalPlot) {
                return
            }
            this.$nextTick(() => {
                this.drawPlot()
            })
        },
        /**
         * Rebuild the traces in place. Bound to the settings that change trace content or geometry
         * without invalidating the plot itself.
         */
        refreshTraces () {
            this.$nextTick(() => {
                // A trace width can name another plot, which is taken by drawing the plot anew.
                const signalPlot = this.$store.getters.getBiosignalPlot(modulePlotRenderer(this.SETTINGS))
                if (this.signalPlot && toRaw(this.signalPlot) !== signalPlot) {
                    this.drawPlot()
                } else {
                    this.addTraces()
                }
            })
        },
        addTraces () {
            if (!this.signalPlot) {
                return
            }
            // Clear possible pre-existing traces
            this.signalPlot.clearAll()
            this.visibleChannels = 0
            const columns = traceColumnsFor(this.SETTINGS, this.plot.offsetWidth, window.devicePixelRatio)
            // A trace reduced to pixel columns reads every datapoint.
            const factor = columns ? 1 : this.downSampleFactor
            // Either use montage configuration or raw configuration
            const channels = this.RESOURCE.activeMontage?.channels || this.RESOURCE.channels
            this.tracedChannels = (toRaw(channels) as unknown[]).map(chan => toRaw(chan))
            const useRaw = !this.RESOURCE.activeMontage
            if (useRaw) {
                // Raw montage needs the number of visible channels as a reference for offset calculation.
                // A kept variant shares the row of its channel and is not counted.
                for (const chan of channels) {
                    if (shouldDisplayChannel(chan, useRaw, this.SETTINGS) && !chan.variantOf) {
                        this.visibleChannels++
                    }
                }
            }
            for (const chan of channels as (BiosignalChannel | MontageChannel)[]) {
                if (!shouldDisplayChannel(chan, useRaw, this.SETTINGS)) {
                    // Skip invisible channels (this also checks for null channel)
                    continue
                }
                const chanType = chan.modality
                // A modality with no colour of its own (`sao2`, `misc` and any a montage introduces) is drawn in the
                // default colour; without the fallback the destructuring below throws and no trace is drawn at all.
                const [r, g, b, a] = (!useRaw && chanType
                                    ? this.SETTINGS.trace.colorSides && chanType === 'eeg'
                                      ? chan.laterality === 's' ? this.SETTINGS.trace.color.sin
                                        : chan.laterality === 'd' ? this.SETTINGS.trace.color.dex
                                        : chan.laterality === 'z' ? this.SETTINGS.trace.color.mid
                                        : this.SETTINGS.trace.color[chanType]
                                      : this.SETTINGS.trace.color[chanType as "eeg"/* Trick to avoid TS lint errors */]
                                    : undefined) ?? this.SETTINGS.trace.color.default
                const color = new PlotColor(r, g, b, a)
                const dispPol = resolveDisplayPolarity(chan.displayPolarity, this.SETTINGS.displayPolarity, 'up')
                const sensitivity = chan.sensitivity || this.RESOURCE.sensitivity
                const scale = chan.scale || 0
                // Allocate room for every datapoint the view can contain, plus one past its edge:
                // rounding down would truncate the last in-range sample, and the surplus point lets
                // the line reach the edge (`initData` gives it its true, clipped x).
                const sigLen = Math.ceil(this.viewRange*chan.samplingRate/factor) + 1
                const samplesPerPx = Math.floor(this.viewRange*chan.samplingRate/factor)
                                     / this.plot.offsetWidth
                const line = new PlotTrace(
                    this.signalPlot,
                    color,
                    sigLen,
                    sensitivity,
                    chan.samplingRate,
                    samplesPerPx,
                    factor,
                    dispPol,
                    scale,
                    chan.offset?.baseline || 0,
                    this.viewRange,
                    columns
                )
                line.width = traceWidthFor(this.SETTINGS.trace.width, chanType)
                line.range = traceRange(chan)
                if (chan.variantOf) {
                    // A kept variant is drawn at reduced opacity over its channel, and at full opacity when that
                    // channel is not shown.
                    const primaryVisible = (channels as BiosignalChannel[]).some(
                        c => !c.variantOf && c.name === chan.variantOf && shouldDisplayChannel(c, useRaw, this.SETTINGS)
                    )
                    if (primaryVisible) {
                        line.opacity = 0.5
                    }
                }
                this.signalPlot.addChannel(line)
            }
            this.updateTraces()
        },
        cancelPointerEventHandlers (operation: PointerInteraction, event?: PointerEvent) {
            while (this.pointerEventHandlers[operation].length) {
                const handler = this.pointerEventHandlers[operation].shift()
                if (handler) {
                    handler(event)
                }
            }
        },
        /**
         * Draw (or re-draw) the WebGL plot.
         * This is required whenever the configuration of channels is changed.
         */
        drawPlot () {
            if (!this.plot) {
                return
            }
            if (!this.viewRange) {
                this.updateOnViewRange = true
                return
            }
            this.updatingPlot = true
            const signalPlot = this.$store.getters.getBiosignalPlot(modulePlotRenderer(this.SETTINGS))
            if (this.signalPlot && toRaw(this.signalPlot) !== signalPlot) {
                // The traces are built anew on the plot the settings name, so the plot held until now is emptied.
                this.signalPlot.clearAll()
            }
            this.signalPlot = signalPlot
            // Use absolute width
            this.signalPlot.resetWidth()
            // Give pixels per centimeter as a reference to WebGLPlot
            this.signalPlot.pxPerSensRefUnit = this.$store.state.INTERFACE.app.screenPPI/2.54
            // Recreate the context if configuration parameters don't match
            if (
                this.signalPlot.configParams?.antialias !== this.SETTINGS.antialiasing
            ) {
                const config = {
                    antialias: this.SETTINGS.antialiasing,
                } as BiosignalPlotConfig
                this.signalPlot.recreate(config)
            }
            this.signalPlot.addTo(this.plot)
            this.canvas = this.plot.children[0] as HTMLCanvasElement
            this.addTraces()
        },
        getPointerPosition (event: PointerEvent | Touch) {
            const divBot = this.plot.getBoundingClientRect().bottom
            const yPos = divBot - event.clientY
            const containerH = this.plot.getBoundingClientRect().height
            const relY = yPos/containerH
            const contLeft = this.plot.getBoundingClientRect().left
            const pointerLeft = event.clientX - contLeft
            // For a cascade montage every row covers a different recording-time slice, so the
            // cursor's seconds-from-row-start has to be added to the row's start time rather than
            // to viewStart directly. The cascade helpers do the row-index hit-test from `relY`.
            // For regular montages the row math collapses to the existing formula.
            const active = this.RESOURCE.activeMontage
            let position: number
            if (active?.isCascade) {
                const cascade = active as BiosignalCascadeMontage
                const rowIndex = cascade.getRowAtY(relY)
                const secondsWithinRow = pointerLeft / this.pxPerSecond
                position = cascade.getTimeAtRowPosition(rowIndex, secondsWithinRow)
            } else {
                position = pointerLeft / this.pxPerSecond + this.RESOURCE.viewStart
            }
            return {
                /** Pointer position in seconds from recording start. */
                position,
                /** Relative y-position as fraction of plot height (from the bottom). */
                relY,
                /** Absolute x-position in pixels from the left of the plot. */
                x: pointerLeft,
                /** Absolute y-position in pixels from the bottom of the plot. */
                y: yPos,
            }
        },
        /**
         * Move the view backward `step` amount of seconds from the current location.
         * @param step - amount of seconds (optional, defaults to page length setting)
         */
        goBackward (step?: number) {
            // Browse left
            if (this.updatingPlot) {
                return
            }
            this.$emit('go-backward', step)
        },
        /**
         * Move the view forward `step` amount of seconds from the current location.
         * @param step - amount of seconds (optional, defaults to page length setting)
         */
        goForward (step?: number) {
            // Browse right
            if (this.updatingPlot) {
                return
            }
            this.$emit('go-forward', step)
        },
        handleActiveMontageChange () {
            // Wait for the change in active recording to propagate
            this.$nextTick(() => {
                this.drawPlot()
                // Start the caching process only after the first view has been loaded,
                // because it can take some time to calculate the first cached segment.
                // Deliberately not awaited: the caching runs alongside the drawn view, and the
                // handler is what keeps it from surfacing as an unhandled rejection. A study closed
                // while a cache read is in flight rejects it, which is a routine way for this call
                // to end rather than a failure the reader has to act on.
                this.RESOURCE.activeMontage?.cacheSignals()
                    .catch((reason: unknown) => Log.warn(
                        `Caching the active montage did not complete: ${String(reason)}`, 'EegPlot'
                    ))
            })
        },
        handleKeydown (event: KeyboardEvent) {
            if (Object.keys(this.keydownTimeouts).indexOf(event.key) === -1) {
                // Pressed key is not in registered hotkeys, abort
                return
            }
            // Check that no interval or timeout is currently active
            for (const interval of Object.values(this.keydownIntervals)) {
                if (interval) {
                    return
                }
            }
            for (const timeout of Object.values(this.keydownTimeouts)) {
                if (timeout) {
                    return
                }
            }
            const key = event.key as EegNavigationKey
            event.preventDefault()
            // Use page keys for page navigation and arrow keys for single second navigation.
            // Shift + arrow function the same as page up/down for keyboards without those keys.
            // Never move more than the number of full seconds visible on page to avoid skipping data.
            if (key === 'PageUp' || key === 'ArrowLeft') {
                // Step of zero will perform the distance calculation in parent component.
                const step = event.key === 'PageUp' || event.shiftKey ? 0 : 1
                this.keydownTimeouts[key] = window.setTimeout(() => {
                    this.keydownTimeouts[key] = 0
                    this.goBackward(step)
                    this.keydownIntervals[key] = window.setInterval(() => {
                        this.goBackward(step)
                    }, this.SETTINGS.continuousBrowseInterval)
                }, this.SETTINGS.continuousBrowseDelay)
                this.goBackward(step)
            } else if (key === 'PageDown' || key === 'ArrowRight') {
                const step = event.key === 'PageDown' || event.shiftKey ? 0 : 1
                this.keydownTimeouts[key] = window.setTimeout(() => {
                    this.keydownTimeouts[key] = 0
                    this.goForward(step)
                    this.keydownIntervals[key] = window.setInterval(() => {
                        this.goForward(step)
                    }, this.SETTINGS.continuousBrowseInterval)
                }, this.SETTINGS.continuousBrowseDelay)
                this.goForward(step)
            }
        },
        handleKeyup (event: KeyboardEvent) {
            const key = event.key
            if (Object.keys(this.keydownTimeouts).indexOf(key) !== -1) {
                // Don't want one key to trigger multiple responses.
                event.preventDefault()
                if (key === 'PageUp' || key === 'ArrowLeft') {
                    if (this.keydownTimeouts[key]) {
                        // If the interval hasn't started yet, stop the timeout and go back one step
                        window.clearTimeout(this.keydownTimeouts[key])
                        this.keydownTimeouts[key] = 0
                    } else if (this.keydownIntervals[key]) {
                        // Clear the interval if it's running
                        window.clearInterval(this.keydownIntervals[key])
                        this.keydownIntervals[key] = 0
                    }
                } else if (key === 'PageDown' || key === 'ArrowRight') {
                    if (this.keydownTimeouts[key]) {
                        window.clearTimeout(this.keydownTimeouts[key])
                        this.keydownTimeouts[key] = 0
                    } else if (this.keydownIntervals[key]) {
                        window.clearInterval(this.keydownIntervals[key])
                        this.keydownIntervals[key] = 0
                    }
                }
            } else if (event.altKey) {
                // Special actions that require the alt (or opt) key to be pressed.
                // For example, up and down arrow keys are used for mouseless navigation so we can't
                // just use them as such.
                if (key === 'ArrowUp' || key === 'ArrowDown') {
                    event.preventDefault()
                    // Up draws the signal larger, which is the next smaller value per unit of height.
                    const sensitivity = steppedSensitivity(
                        presentedSensitivity(this.SETTINGS, this.RESOURCE.setup?.name),
                        this.RESOURCE.sensitivity,
                        key === 'ArrowUp' ? -1 : 1
                    )
                    if (sensitivity !== null) {
                        this.$store.dispatch('eeg.set-sensitivity', sensitivity)
                    }
                }
                // TODO: Left and right arrows to control the page width.
            }
        },
        /**
         * Handle pointer down event on the overlay.
         */
        handlePointerdown (event: PointerEvent, handleTouch = false) {
            const isTouch = event.pointerType === 'touch'
            if (isTouch && !handleTouch) {
                // Not time for this yet.
                this.start.pointer = event
                return
            }
            if (handleTouch && !this.start.touch) {
                return
            }
            if (!event.button) {
                if (this.clickCountResetTimer) {
                    window.clearTimeout(this.clickCountResetTimer)
                }
                // Add to the consecutive click count.
                this.consecutiveClickCount++
                this.clickCountResetTimer = window.setTimeout(() => {
                    // Reset the click count after a short delay.
                    this.consecutiveClickCount = 0
                }, DOUBLE_CLICK_THRESHOLD)
            }
            // Only support left and right mouse button events.
            if (![0, 2].includes(event.button) && !isTouch) {
                return
            }
            // Cancel drag if right mouse button is pressed while left button is dragging or vice versa.
            if (
                (this.pointerButton === 0 && event.button === 2) ||
                (this.pointerButton === 2 && event.button === 0)
            ) {
                this.cancelPointerEventHandlers('drag', event)
                return
            }
            // Prevent other pointer events during drag.
            if (this.pointerButton !== NO_POINTER_BUTTON_DOWN) {
                return
            }
            // Save initial pointer down position.
            const initialEvent = event
            const divBot = this.plot.getBoundingClientRect().bottom
            const {
                relY,
                position: initialPos,
                x: initialLeft,
            } = this.getPointerPosition(initialEvent)
            // We want to determine, if the user clicked the pointer down on a particular channel.
            // getChannelAtYPosition in recording requires the relative y-location from container bottom.
            const channelProps = initialEvent.shiftKey ? null : this.RESOURCE.getChannelAtYPosition(relY)
            this.pointerButton = initialEvent.button
            const threshold = this.pointerDragThreshold
            let overThreshold = false
            const pointerMove = (left: number, top: number, meta?: OverlayPointerEventMeta) => {
                // Only drag on channels, or between them with shift held or a global drag allowed.
                if (!channelProps && !initialEvent.shiftKey && !this.globalDrag) {
                    return
                }
                // Route through getPointerPosition so cascade montages map the pointer's (x, y)
                // back to the correct row's recording time. Without this every drag past row 0
                // would compute time as if it were on row 0 — selections render on the wrong
                // row and `range[1]` lands at the wrong recording time.
                const pointerPos = meta?.event
                    ? this.getPointerPosition(meta.event).position
                    : left/this.pxPerSecond + this.RESOURCE.viewStart
                // Allow drag in both directions
                const dif = left - initialLeft
                // Wait for dif to exceed threshold at least once before considering this a drag action.
                if (!overThreshold) {
                    if (Math.abs(dif) < threshold) {
                        return
                    } else {
                        overThreshold = true
                    }
                }
                const pointerY = divBot - top
                const customEv = new CustomEvent('plotpointerdrag', {
                    detail: {
                        channelProps: channelProps,
                        pointerButton: event.button,
                        pointerPosition: [left, pointerY],
                        position: pointerPos,
                        startPos: initialPos,
                        // Event properties.
                        ctrlKey: event.ctrlKey,
                        shiftKey: event.shiftKey,
                    },
                })
                this.$emit('pointer-drag', customEv)
            }
            const pointerUp = (_left: number, _top: number, meta: OverlayPointerEventMeta) => {
                // Only end drag event if the original button is released.
                if (event.button !== this.pointerButton) {
                    return
                }
                this.pointerButton = NO_POINTER_BUTTON_DOWN
                // Same cascade-aware routing as pointerMove — re-deriving timePos from raw `left`
                // here would drop the row offset and the drag-end event would land on row 0.
                const { x, y, position: timePos } = this.getPointerPosition(meta.event!)
                const customEv = new CustomEvent('plotpointerup', {
                    detail: {
                        channelProps: channelProps,
                        pointerButton: event.button,
                        pointerPosition: [x, y],
                        position: timePos,
                        startPos: initialPos,
                        // Event properties.
                        ctrlKey: event.ctrlKey,
                        shiftKey: event.shiftKey,
                    },
                })
                if (!overThreshold) {
                    if (this.consecutiveClickCount > 1) {
                        // If there were multiple clicks, emit a double-click event.
                        this.$emit('double-click', customEv)
                    } else {
                        // Simply report a pointer up event if drag range is insufficient
                        this.$emit('pointer-up', customEv)
                    }
                } else {
                    this.$emit('pointer-drag-end', customEv)
                }
            }
            // The other button pressed during a drag cancels it, and a click in progress with it.
            const pointerChord = () => {
                this.pointerButton = NO_POINTER_BUTTON_DOWN
                this.$emit('pointer-drag-cancel')
            }
            this.overlay.trackPointer(event, { chord: pointerChord, move: pointerMove, up: pointerUp })
            const customEv = new CustomEvent('plotpointerdown', {
                detail: {
                    channelProps: channelProps,
                    pointerButton: this.pointerButton,
                    position: initialPos,
                    startPos: initialPos,
                    // Event properties.
                    ctrlKey: event.ctrlKey,
                    shiftKey: event.shiftKey,
                },
            })
            this.$emit('pointer-down', customEv)
        },
        handlePointerleave (event: PointerEvent) {
            if (event.pointerType === 'touch') {
                // This is a touch event, do not handle it.
                return
            }
            if (this.pointerButton !== NO_POINTER_BUTTON_DOWN) {
                // Left overlay in the middle of a drag operation
                this.pointerButton = NO_POINTER_BUTTON_DOWN
                this.overlay.style.pointerEvents = 'none'
                // Execute possible stored drag event handlers
                this.cancelPointerEventHandlers('drag', event)
            }
        },
        handleTouchend (event: TouchEvent) {
            if (event.touches.length) {
                // If there are still active touches, do not handle the end event.
                return
            }
            if (event.changedTouches.length !== 1) {
                // If there are multiple touches, do not handle the end event.
                return
            }
            const touch = event.changedTouches[0]
            const start = this.start.touch?.touches[0]
            const startTime = this.start.touch?.timeStamp || 0
            const isDrag = (event.timeStamp - startTime) > SWIPE_TIME_THRESHOLD
            if (start) {
                // If there is an active touch event, it means that the user has released the touch.
                const relX = touch.clientX - start.clientX
                if (relX > SWIPE_RANGE_THRESHOLD && !isDrag) {
                    // Swipe right -> go back
                    this.goBackward()
                } else if (relX < -SWIPE_RANGE_THRESHOLD && !isDrag) {
                    // Swipe left -> go forward
                    this.goForward()
                } else if (!isDrag) {
                    // No significant swipe or drag, just emit a pointer up event.
                    const { relY, position } = this.getPointerPosition(start)
                    const customEv = new CustomEvent('plotpointerup', {
                        detail: {
                            altKey: false,
                            channelProps: this.RESOURCE.getChannelAtYPosition(relY),
                            pointerButton: 0, // Single-touch events always use the left mouse button.
                            pointerPosition: [touch.clientX, touch.clientY],
                            pointerType: 'touch',
                            position,
                            startPos: position,
                            ctrlKey: false,
                            shiftKey: false,
                        },
                    })
                    // Track double-clicks (double-taps).
                    if (this.clickCountResetTimer) {
                        window.clearTimeout(this.clickCountResetTimer)
                    }
                    // Add to the consecutive click count.
                    this.consecutiveClickCount++
                    this.clickCountResetTimer = window.setTimeout(() => {
                        this.consecutiveClickCount = 0
                    }, DOUBLE_CLICK_THRESHOLD)
                    if (this.consecutiveClickCount > 1) {
                        // If there were multiple taps, emit a double-click event.
                        this.$emit('double-click', customEv)
                        this.consecutiveClickCount = 0
                    } else {
                        // Simply report a pointer up event if drag range is insufficient.
                        this.$emit('pointer-up', customEv)
                    }
                } else if (Math.abs(relX) < SWIPE_RANGE_THRESHOLD) {
                    // Long-press without swipe.
                    const { relY, position, x, y } = this.getPointerPosition(event.changedTouches[0])
                    const channelProps = this.RESOURCE.getChannelAtYPosition(relY)
                    // Touch end happens at the same point as `position` was sampled, so reuse the
                    // cascade-aware value rather than re-deriving from raw x (which would land on
                    // row 0 for any touch past the first cascade row).
                    const customEv = new CustomEvent('plotpointerup', {
                        detail: {
                            channelProps: channelProps,
                            pointerButton: 2, // Simulate right-click.
                            pointerPosition: [x, y],
                            position,
                            startPos: position,
                        },
                    })
                    this.$emit('pointer-up', customEv)
                }
                this.start.touch = null
            } else {
                // Remove possible drag event handlers.
                this.cancelPointerEventHandlers('drag')
            }
        },
        /**
         * Handle touch move event (technically a pointer move, but this only gets triggered on touch events).
         */
        handleTouchmove (event: PointerEvent) {
            if (!this.start.touch || !this.start.pointer) {
                // If there is no active touch event, do not handle the move event.
                return
            }
            if (event.timeStamp - this.start.touch.timeStamp < SWIPE_TIME_THRESHOLD) {
                // If there is still time left for a swipe, don't handle this event.
                return
            }
            // If this is too slow for a swipe, handle as move event.
            this.handlePointerdown(this.start.pointer, true)
        },
        handleTouchstart (event: TouchEvent) {
            // Emit an event to signal that the user has touched on the plot.
            this.$emit('touch-start', event)
            if (event.touches.length !== 1 || this.start.touch) {
                // If there are multiple touches, do not handle the start event.
                return
            }
            //const touch = event.touches[0]
            this.start.touch = event
        },
        handleWheelEvent (event: WheelEvent) {
            this.wheelDelta += event.deltaY
            if (Math.abs(this.wheelDelta) >= WHEEL_TRIGGER_THRESHOLD) {
                const step = Math.min(this.SETTINGS.pageLength, Math.floor(this.visibleRange))
                if (event.deltaY > 0) {
                    // Wheel scrolled down -> browse forward.
                    this.goForward(step)
                } else {
                    // Reset the delta.
                    this.goBackward(step)
                }
                this.wheelDelta = 0
            }
        },
        removeAllPointerEventHandlers (operation: PointerInteraction) {
            this.pointerEventHandlers[operation].splice(0)
        },
        removePointerEventHandler (operation: PointerInteraction, handler: (event?: PointerEvent) => void) {
            for (let i=0; i<this.pointerEventHandlers[operation].length; i++) {
                if (this.pointerEventHandlers[operation][i] === handler) {
                    this.pointerEventHandlers[operation].splice(i, 1)
                }
            }
        },
        resize () {
            this.wrapper.style.width = `${this.dimensions[0]}px`
            this.wrapper.style.height = `${this.dimensions[1]}px`
            // Borders go on the frame over the plot rather than on the wrapper, where they would narrow the canvas
            // and offset it from the time grid, which spans the full dimensions.
            if (this.SETTINGS.border.left) {
                const borderStyle = this.SETTINGS.border.left.style
                const borderWidth = this.SETTINGS.border.left.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.left.color)
                this.frame.style.borderLeft = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.frame.style.borderLeft = `none`
            }
            if (this.SETTINGS.border.right) {
                const borderStyle = this.SETTINGS.border.right.style
                const borderWidth = this.SETTINGS.border.right.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.right.color)
                this.frame.style.borderRight = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.frame.style.borderRight = `none`
            }
            if (this.SETTINGS.border.top) {
                const borderStyle = this.SETTINGS.border.top.style
                const borderWidth = this.SETTINGS.border.top.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.top.color)
                this.frame.style.borderTop = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.frame.style.borderTop = `none`
            }
            if (this.SETTINGS.border.bottom) {
                const borderStyle = this.SETTINGS.border.bottom.style
                const borderWidth = this.SETTINGS.border.bottom.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.bottom.color)
                this.frame.style.borderBottom = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.frame.style.borderBottom = `none`
            }
        },
        /**
         * Update trace amplitudes and offsets to fit current plot height.
         */
        updateTraceHeights () {
            this.signalPlot?.update()
        },
        /**
         * Whether the traces were made from `channels`: the same channel objects, in the same order.
         * @param channels - The channels the plot is about to draw.
         */
        tracesMatch (channels: readonly unknown[]) {
            const traced = this.tracedChannels
            return traced.length === channels.length && channels.every((chan, i) => toRaw(chan) === traced[i])
        },
        /**
         * Whether `range` is still the range the current view would request. A read settles after the view may have
         * moved on: the cache commission a montage update awaits first settles only when the fill it started ends, and
         * on a recording cached whole that is the end of the whole file. Drawing such a response paints the traces of
         * a view the reader has left, and the newer update the move issued draws in its place.
         * @param range - Range the read was issued for, as built by `viewTraceRange`.
         */
        isCurrentView (range: number[]) {
            const current = this.viewTraceRange()
            return range[0] === current[0] && range[1] === current[1]
        },
        /**
         * Range to request for the current view: one sample period of the slowest visible channel past the view end
         * so every trace has a datapoint at or beyond the edge (see `edgePadding`). Samples outside the view are
         * positioned by time and clipped by the renderer.
         */
        viewTraceRange () {
            return [
                this.RESOURCE.viewStart,
                this.RESOURCE.viewStart + this.viewRange + this.edgePadding(),
            ]
        },
        /**
         * Refresh trace data in an already existing WebGL plot.
         */
        updateTraces () {
            if (!this.signalPlot) {
                return
            }
            if (!this.viewRange) {
                return
            }
            // Y-axis values for each channel
            // TODO: ampScale and sensitivity into trace properties?
            const range = this.viewTraceRange()
            this.updatingPlot = true
            if (!this.RESOURCE.activeMontage) {
                // Raw mode runs on the view-anchored request protocol: the request either returns
                // the covered data or an explicit pending handle that resolves once the rolling
                // window has slid over the view — no cache-status polling, no coverage gate.
                this.requestAndDrawTraces(range)
                return
            }
            this.requestAndDrawMontageTraces(range)
        },
        /**
         * Montage-mode trace update: drive the rolling window over the view with a coordinated
         * slide, then read the derived signals — the montage worker computes them under a single
         * input-lock hold, so the response is either consistent data or an honest empty part.
         * Empty and failed reads keep the current frame; the next view change or covering cache
         * update issues a fresh read.
         */
        async requestAndDrawMontageTraces (range: number[]) {
            const covered = await this.RESOURCE.cacheSignals()
            if (this.destroyed || !this.signalPlot || !this.isCurrentView(range)) {
                return
            }
            if (!covered) {
                Log.warn(`Sliding the signal cache over the view failed.`, 'EegPlot')
                return
            }
            const response = await this.RESOURCE.getAllSignals(range)
            if (this.destroyed || !this.signalPlot || !this.isCurrentView(range)) {
                return
            }
            if (!response || !response.signals.some((s) => (s?.data?.length ?? 0) > 0)) {
                // Superseded, or the window moved off the view before the read — the newer
                // update (or the covering cache update) draws in this one's place.
                return
            }
            this.drawSignalPart(response)
        },
        /**
         * Raw-mode trace update via the view-anchored request protocol. Draws the resident part
         * of a partial response immediately, awaits the terminal state, and draws on `ready`.
         * A superseded request is a no-op (the newer request draws in its place); an error keeps
         * the current frame — the next view change or cache update issues a fresh request.
         */
        async requestAndDrawTraces (range: number[]) {
            const request = await this.RESOURCE.requestSignals(range)
            if (this.destroyed || !this.signalPlot || !this.isCurrentView(range)) {
                return
            }
            if (request.status === 'partial') {
                this.drawSignalPart(request.part)
            }
            const outcome = request.status === 'pending' || request.status === 'partial'
                            ? await request.ready
                            : request
            if (this.destroyed || !this.signalPlot || !this.isCurrentView(range)) {
                return
            }
            if (outcome.status === 'ready') {
                this.drawSignalPart(outcome.part)
            } else if (outcome.status === 'error') {
                Log.warn(
                    `Signal request for range [${range[0]}, ${range[1]}] failed: ${outcome.reason}`,
                    'EegPlot'
                )
            }
        },
        /**
         * Push one view-anchored signal part to the WebGL traces. Channel arrays are indexed with
         * sample 0 at the view start; an empty channel array is drawn as an explicit zero line.
         */
        drawSignalPart (response: SignalCachePart) {
            if (!this.signalPlot) {
                return
            }
            // Either fetch raw signals or montage signals
            const chans = this.RESOURCE.activeMontage?.channels || this.RESOURCE.channels
            const useRaw = !this.RESOURCE.activeMontage
            // A new width changes the length of every trace, and a new channel list (a montage that showed or hid a
            // group, or swapped its sides) changes which traces there are.
            const resized = this.signalPlot.width !== this.plot.offsetWidth
            if (resized) {
                this.signalPlot.resetWidth()
            }
            if ((resized && this.pxPerSecond) || !this.tracesMatch(chans)) {
                this.addTraces()
            }
            // Traces and channels are paired in order, skipping the channels that are not drawn. Both bounds hold on
            // every step, so a plot with more traces than drawable channels runs out of channels instead of reading
            // past them.
            const last = Math.min(chans.length, response.signals.length)
            let i = 0
            for (const line of this.signalPlot.traces) {
                while (i < last && !shouldDisplayChannel(chans[i], useRaw, this.SETTINGS)) {
                    i++
                }
                if (i >= last) {
                    break
                }
                const chan = chans[i]
                // Update properties if needed
                const dispPol = resolveDisplayPolarity(chan.displayPolarity, this.SETTINGS.displayPolarity, 'up')
                if (line.polarity !== dispPol) {
                    line.polarity = dispPol
                }
                const scale = chan.scale || 0
                if (line.scale !== scale) {
                    line.scale = scale
                }
                line.range = traceRange(chan)
                const sensitivity = (chan as MontageChannel).sensitivity || this.RESOURCE.sensitivity
                if (line.sensitivity !== sensitivity) {
                    line.sensitivity = sensitivity
                }
                if (!response.signals[i]?.data.length) {
                    // Error response from worker, set all signals to zero
                    line.setData(0)
                } else {
                    line.setData(response.signals[i].data)
                }
                i++
            }
            this.applyEpochFade()
            this.newSignalData = true
        },
        /**
         * Fade each trace outside the focused epoch when centered (semi-epoch) display is
         * active: the focused epoch keeps the trace's base colour, the flanking context is
         * drawn via colour segments blended toward the background. Clears segments when
         * `epochFocus` is null (full display or not in epoch mode).
         */
        applyEpochFade () {
            const traces = this.signalPlot?.traces
            if (!traces) {
                return
            }
            const focus = this.epochFocus
            if (!focus || !this.viewRange) {
                for (const line of traces) {
                    if (line.colorSegments) {
                        line.colorSegments = null
                    }
                }
                return
            }
            const viewStart = this.RESOURCE.viewStart
            const [focusStart, focusEnd] = focus
            for (const line of traces) {
                const len = line.length
                if (!len) {
                    line.colorSegments = null
                    continue
                }
                // Vertex index of an absolute time within this trace's page.
                const leftIdx = Math.round(((focusStart - viewStart) / this.viewRange) * len)
                const rightIdx = Math.round(((focusEnd - viewStart) / this.viewRange) * len)
                const fade = this.fadeColorFor(line.color)
                const segments: BiosignalTraceColorSegment[] = []
                if (leftIdx > 0) {
                    segments.push({ start: 0, end: Math.min(leftIdx, len - 1), color: fade })
                }
                if (rightIdx < len - 1) {
                    segments.push({ start: Math.max(0, rightIdx), end: len - 1, color: fade })
                }
                line.colorSegments = segments.length ? segments : null
            }
        },
        fadeColorFor (color: BiosignalPlotColor) {
            const f = EPOCH_CONTEXT_FADE
            return new PlotColor(
                color.r + (1 - color.r) * f,
                color.g + (1 - color.g) * f,
                color.b + (1 - color.b) * f,
                color.a,
            )
        },
    },
    beforeMount () {
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    async mounted () {
        // Add component styles to shadow root
        // Add overlay event listeners
        // Update filters in case they have been changed since this montage was constructed
        await this.RESOURCE.activeMontage?.updateFilters()
        // Add property update handlers
        this.RESOURCE.onPropertyChange(
            [
                'filters',
                'channels',
                'invertedSignals',
                'sensitivity',
                'viewStart',
            ],
            this.updateTraces,
            this.ID
        )
        this.RESOURCE.onPropertyChange('activeMontage', this.handleActiveMontageChange, this.ID)
        // Limit displayed signal sampling rate to improve performance
        if (
            this.RESOURCE.samplingRate && this.SETTINGS.downsampleLimit &&
            this.RESOURCE.samplingRate >= 2*this.SETTINGS.downsampleLimit*2
        ) {
            this.downSampleFactor = Math.floor(this.RESOURCE.samplingRate/this.SETTINGS.downsampleLimit)
        }
        if ((this.RESOURCE.samplingRate || 0) >= 500) {
        }
        // Handle key press events
        window.addEventListener('keydown', this.handleKeydown, false)
        window.addEventListener('keyup', this.handleKeyup, false)
        // Reload the plot or refresh its traces when the settings governing either change.
        this.addPropertyChangeHandler(`${this.SCOPE}.antialiasing`, this.reloadPlot)
        this.addPropertyChangeHandler(`${this.SCOPE}.displayPolarity`, this.refreshTraces)
        this.addPropertyChangeHandler(`${this.SCOPE}.downsampleToPixels`, this.refreshTraces)
        this.addPropertyChangeHandler(`${this.SCOPE}.plotRenderer`, this.reloadPlot)
        // With the WebGL plot lost for good, the automatic renderer names the canvas plot.
        this.$store.state.addEventListener(WEBGL_PLOT_LOST_EVENT, this.refreshTraces, this.ID)
        this.addPropertyChangeHandler(`${this.SCOPE}.trace`, this.refreshTraces)
        this.addPropertyChangeHandler(`${this.SCOPE}.epochMode`, this.refreshTraces)
        // Trigger element resize in parent component once this component is done loading
        this.$emit('loaded')
        // Redraw when a cache update covers the current view. The request protocol answers with
        // whatever is resident at the moment of the request, so during a progressive (full-load)
        // caching pass the first frames can be short of the view; each covering status advance
        // issues one more update until the view is fully drawn. Spurious calls are cheap — a
        // covered view resolves in a single coordinated read.
        // An update counts when either end of the status moves. A recording opened past its start loads the part
        // at the view first, often up to the recording end, and the fill from the start then only moves the
        // status start; skipping that update keeps whatever the view drew before the start was in the cache.
        let prevCacheStart = -1
        let prevCacheEnd = -1
        this.RESOURCE.onPropertyChange('signalCacheStatus', () => {
            const cacheStart = this.RESOURCE.signalCacheStatus[0]
            const cacheEnd = this.RESOURCE.signalCacheStatus[1]
            if (cacheStart === prevCacheStart && cacheEnd === prevCacheEnd) {
                return
            }
            prevCacheStart = cacheStart
            prevCacheEnd = cacheEnd
            const covers = cacheEnd > 0
                           && cacheStart <= this.RESOURCE.viewStart
                           && cacheEnd >= this.RESOURCE.viewStart + this.viewRange
            if (covers) {
                this.$nextTick(() => {
                    this.updateTraces()
                })
            }
        }, this.ID)
        this.$nextTick(() => {
            this.drawPlot()
            // Initial frame: the request paths wait for coverage internally, so the first
            // update can be issued directly regardless of the cache state at mount.
            this.updateTraces()
        })
        /**
         * Anomation frame processer to update the plot if necessary.
         */
        const newFrame = () => {
            if (this.newSignalData) {
                this.signalPlot?.update()
                this.newSignalData = false
                this.updatingPlot = false
                // We need to update the dsiplayed view start so that the navigator will be updated only after the
                // visible signals have updated.
                this.RESOURCE.displayViewStart = this.RESOURCE.viewStart
                this.$emit('plot-updated')
            }
            if (!this.destroyed) {
                this.nextAnimationFrame = requestAnimationFrame(newFrame)
            }
        }
        // Start animation frame loop.
        this.nextAnimationFrame = requestAnimationFrame(newFrame)
    },
    beforeUnmount () {
        // Stop the anomation frame loop.
        cancelAnimationFrame(this.nextAnimationFrame)
        this.destroyed = true
        // Remove all remaining leave handlers
        this.cancelPointerEventHandlers('drag')
        // Remove property update handlers
        this.RESOURCE.removeAllEventListeners(this.ID)
        this.$store.state.removeEventListener(WEBGL_PLOT_LOST_EVENT, this.refreshTraces, this.ID)
        // Remove key press handlers
        window.removeEventListener('keydown', this.handleKeydown, false)
        window.removeEventListener('keyup', this.handleKeyup, false)
        // Clear possible running timeouts and intervals
        for (const interval of Object.values(this.keydownIntervals)) {
            window.clearInterval(interval)
        }
        for (const timeout of Object.values(this.keydownTimeouts)) {
            window.clearTimeout(timeout)
        }
        // Unsubscribe from store
        this.removePropertyChangeHandlers()
    },
})
</script>

<style scoped>
[data-component="eeg-plot"] {
    position: absolute;
    top: 0;
    left: 0;
    touch-action: none;
}
    .plot {
        width: 100%;
        height: 100%;
    }
    .frame {
        position: absolute;
        inset: 0;
        pointer-events: none;
    }
</style>
