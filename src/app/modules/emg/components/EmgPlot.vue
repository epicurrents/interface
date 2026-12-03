<template>
    <div data-component="emg-plot" ref="wrapper">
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
    </div>
</template>

<script lang="ts">
/**
 * EMG recording plot.
 */
import { defineComponent, PropType, reactive, Ref, ref, toRaw } from "vue"
import { T } from "#i18n"
import type {
    BiosignalCascadeMontage,
    BiosignalChannel,
    MontageChannel,
    SettingsColor,
} from "@epicurrents/core/types"
import { EmgRecording } from "@epicurrents/emg-module"
import { Log } from "scoped-event-log"
import { useStore } from "vuex"
import { settingsColorToRgba, shouldDisplayChannel } from "@epicurrents/core/util"
import { NUMERIC_ERROR_VALUE } from "@epicurrents/core/util"
import { PointerInteraction } from "#types/interface"
import { useEmgContext } from "#app/modules/emg"
import { EmgNavigationKey } from "../types"
import { rowSpans, stackStart, sweepPage, sweepRange } from "../sweep"
import {
    NO_POINTER_BUTTON_DOWN,
    WEBGL_PLOT_LOST_EVENT,
    modulePlotRenderer,
    resolveDisplayPolarity,
    steppedSensitivity,
    traceColumnsFor,
    traceWidthFor,
} from "#util"
import type {
    OverlayPointerEventMeta,
    PointerEventOverlay,
} from "#app/overlays/PointerEventOverlay.vue"
import { PlotColor, PlotTrace } from "#components"
import type { BiosignalPlot, BiosignalPlotConfig } from "#types/plot"

// Keydown timeout and interval type
type KeydownTimer = {
    [K in EmgNavigationKey]: number
}

const DOUBLE_CLICK_THRESHOLD = 250
const SWIPE_RANGE_THRESHOLD = 100
const SWIPE_TIME_THRESHOLD = 500
const WHEEL_TRIGGER_THRESHOLD = 150
/** Milliseconds before a read the signal service displaced is asked again. */
const READ_RETRY_DELAY = 50
/** Displaced reads asked again in a row before the plot gives up on a view and says so. */
const READ_RETRY_LIMIT = 40

/**
 * One set of cascade row traces and the stack its data was read from. The start is the recording time of the stack's
 * first row, or NaN while the set holds no data. Keeping the start with the data is what lets the sweep draw a set
 * correctly in the frames between a page turn and the arrival of the new stack: a set is drawn by where its data lies,
 * not by the role it was filled for.
 */
type CascadeTraceSet = {
    start: number
    traces: PlotTrace[]
}

export default defineComponent({
    name: 'EmgPlot',
    props: {
        dimensions: {
            type: Array as PropType<number[]>,
            required: true,
        },
        horizontalDivs: {
            type: Number,
            required: true,
        },
        isPlayback: {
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
        verticalDivs: {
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
        const cacheHasData = ref(false)
        const cascadeReveal = ref('')
        const cascadeSets = {
            current: { start: NaN, traces: [] } as CascadeTraceSet,
            previous: { start: NaN, traces: [] } as CascadeTraceSet,
        }
        const cascadeSweepActive = ref(false)
        const canvas = ref<HTMLCanvasElement>() as Ref<HTMLCanvasElement>
        const clickCountResetTimer = 0
        const consecutiveClickCount = ref(0)
        const delayedRefresh = ref(0)
        const readRetries = ref(0)
        const readRetryView = ref('')
        const readRetryTimer = ref(0)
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
        const startOffset = 0
        const updateOnViewRange = ref(false)
        const updatingPlot = ref(false)
        const viewDataAvailable = ref(false)
        const visibleChannels = ref(0)
        const wheelDelta = ref(0)
        const wrapper = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        return {
            cacheHasData,
            /** The sweep state last drawn, so a frame that changes nothing draws nothing. */
            cascadeReveal,
            /** Row traces of the stack in view, and in overwrite sweep of the stack before it. */
            cascadeSets,
            /** True from playback start to its stop or end, through any pause: while true the sweep draws the rows. */
            cascadeSweepActive,
            canvas,
            clickCountResetTimer,
            consecutiveClickCount,
            delayedRefresh,
            /** Reads of the current view asked again in a row, see `retryRead`. */
            readRetries,
            readRetryTimer,
            /** The view `readRetries` counts for; a new view starts the count again. */
            readRetryView,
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
            /** Time offset where audio playback started. */
            startOffset,
            signalPlot,
            /**
             * Operations relying on DOM element dimensions seem very
             * prone to race conditions, so check and postpone plot
             * construction if viewRange has not updated yet.
             */
            updateOnViewRange,
            updatingPlot,
            /** Has the initial view data been available yet. */
            viewDataAvailable,
            visibleChannels,
            /** How much the pointer wheel has rotated since last triggered event. */
            wheelDelta,
            /** Wrapping element around the plot container. */
            wrapper,
            // Scope properties
            ...useEmgContext(store),
        }
    },
    watch: {
        dimensions () {
            // Drawing the entire plot is expensive, so only do it when necessary.
            if (this.dimensions[0] !== this.lastWidth) {
                this.resize()
                this.drawPlot()
                this.lastWidth = this.dimensions[0]
            } else if (this.dimensions[1] !== this.lastHeight) {
                this.resize()
                this.updateTraceHeights()
                this.lastHeight = this.dimensions[1]
            }
        },
        viewRange () {
            if (this.updateOnViewRange) {
                this.updateOnViewRange = false
                this.drawPlot()
            } else {
                this.addTraces()
            }
            // When the window is resized very quickly or abruptly, the last change may not trigger this method, so
            // check one more time after a slight delay (250 ms seems about okay).
            if (this.delayedRefresh) {
                window.clearTimeout(this.delayedRefresh)
            }
            this.delayedRefresh = window.setTimeout(() => {
                this.addTraces()
            }, 250)
        },
    },
    computed: {
        pointerDragThreshold (): number {
            // Require at least 5 mm (~0.2 inches) of pointer movement to register a drag event
            return this.$store.state.INTERFACE.app.screenPPI/5
        },
        pxPerSecond () {
            return this.secPerPage ? this.dimensions[0]/this.secPerPage : 0
        },
        viewRange (): number {
            return this.secPerPage
        },
        /** X-axis range in number of datapoints. */
        xAxisRange (): number {
            return Math.floor(this.viewRange*(this.RESOURCE.samplingRate || 0))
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
         * The active montage when it is a cascade, otherwise null. Read on demand, since the montage is no reactive
         * value.
         */
        activeCascade (): BiosignalCascadeMontage | null {
            const active = this.RESOURCE.activeMontage
            return active?.isCascade ? active as BiosignalCascadeMontage : null
        },
        addPointerEventHandler (operation: PointerInteraction, handler: (event?: PointerEvent) => void) {
            this.pointerEventHandlers[operation].push(handler)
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
        /**
         * Create the row traces of a cascade: one per row for the stack in view and, in overwrite sweep, one more per
         * row for the stack before it.
         */
        addCascadeTraces (cascade: BiosignalCascadeMontage) {
            if (!this.signalPlot) {
                return
            }
            this.signalPlot.clearAll()
            this.visibleChannels = 0
            const columns = traceColumnsFor(this.SETTINGS, this.plot.offsetWidth, window.devicePixelRatio)
            // A trace reduced to pixel columns reads every datapoint.
            const factor = columns ? 1 : this.downSampleFactor
            const makeRows = () => cascade.channels.map((chan) => {
                const [r, g, b, a] = this.SETTINGS.trace.color as SettingsColor
                const dispPol = resolveDisplayPolarity(chan.displayPolarity, this.SETTINGS.displayPolarity, 'up')
                const sigLen = this.viewRange*chan.samplingRate/factor
                const samplesPerPx = Math.floor(sigLen)/this.plot.offsetWidth
                const line = new PlotTrace(
                    this.signalPlot!,
                    new PlotColor(r, g, b, a),
                    sigLen,
                    chan.sensitivity || this.RESOURCE.sensitivity,
                    chan.samplingRate,
                    samplesPerPx,
                    factor,
                    dispPol,
                    chan.scale || 0,
                    chan.offset?.baseline || 0,
                    0,
                    columns
                )
                line.width = traceWidthFor(this.SETTINGS.trace.width, chan.modality)
                // Nothing is drawn until the stack is read, rather than a flat line at every row.
                line.setData(new Float32Array(0))
                this.signalPlot!.addChannel(line)
                return line
            })
            this.cascadeSets.current = { start: NaN, traces: makeRows() }
            this.cascadeSets.previous = {
                start: NaN,
                traces: this.SETTINGS.cascade.sweep === 'overwrite' ? makeRows() : [],
            }
            this.cascadeReveal = ''
            this.updateTraces()
        },
        addTraces () {
            if (!this.signalPlot) {
                return
            }
            const cascade = this.activeCascade()
            if (cascade) {
                this.addCascadeTraces(cascade)
                return
            }
            this.cascadeSets.current = { start: NaN, traces: [] }
            this.cascadeSets.previous = { start: NaN, traces: [] }
            // Clear possible pre-existing traces
            this.signalPlot.clearAll()
            this.visibleChannels = 0
            const columns = traceColumnsFor(this.SETTINGS, this.plot.offsetWidth, window.devicePixelRatio)
            // A trace reduced to pixel columns reads every datapoint.
            const factor = columns ? 1 : this.downSampleFactor
            // Either use montage configuration or raw configuration
            const channels = this.RESOURCE.activeMontage?.channels || this.RESOURCE.channels
            const useRaw = !this.RESOURCE.activeMontage
            if (useRaw) {
                // Raw montage needs the number of visible channels as a reference for offset calculation
                for (const chan of channels) {
                    if (shouldDisplayChannel(chan, useRaw, this.SETTINGS)) {
                        this.visibleChannels++
                    }
                }
            }
            for (const chan of channels as (BiosignalChannel | MontageChannel)[]) {
                if (!shouldDisplayChannel(chan, useRaw, this.SETTINGS)) {
                    // Skip invisible channels (this also checks for null channel)
                    continue
                }
                const [r, g, b, a] = this.SETTINGS.trace.color as SettingsColor
                const color = new PlotColor(r, g, b, a)
                const dispPol = resolveDisplayPolarity(chan.displayPolarity, this.SETTINGS.displayPolarity, 'up')
                const sensitivity = chan.sensitivity || this.RESOURCE.sensitivity
                const scale = chan.scale || 0
                const sigLen = this.viewRange*chan.samplingRate/factor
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
                    0,
                    columns
                )
                line.width = traceWidthFor(this.SETTINGS.trace.width, chan.modality)
                // Nothing is drawn until the signal is read, rather than a flat line.
                line.setData(new Float32Array(0))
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
            // Give pixels per uV as a reference to WebGLPlot.
            this.signalPlot.heightInSensRefUnits = this.verticalDivs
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
            // In a cascade each row is its own slice of the recording, so the pointer's offset into the row is added
            // to the start of the row it is on.
            const cascade = this.activeCascade()
            const position = cascade
                ? cascade.getTimeAtRowPosition(cascade.getRowAtY(relY), pointerLeft/this.pxPerSecond)
                : pointerLeft/this.pxPerSecond + this.RESOURCE.viewStart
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
            const key = event.key as EmgNavigationKey
            event.preventDefault()
            // Use page keys for page navigation and arrow keys for single second navigation.
            // Shift + arrow function the same as page up/down for keyboards without those keys.
            // Never move more than the number of full seconds visible on page to avoid skipping data.
            if (key === 'PageUp' || key === 'ArrowLeft') {
                // Step of zero will perform the distance calculation in parent component.
                const step = this.pageStep()
                this.keydownTimeouts[key] = window.setTimeout(() => {
                    this.keydownTimeouts[key] = 0
                    this.goBackward(step)
                    this.keydownIntervals[key] = window.setInterval(() => {
                        this.goBackward(step)
                    }, this.SETTINGS.continuousBrowseInterval)
                }, this.SETTINGS.continuousBrowseDelay)
                this.goBackward(step)
            } else if (key === 'PageDown' || key === 'ArrowRight') {
                const step = this.pageStep()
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
                        this.SETTINGS.sensitivity[this.SETTINGS.sensitivityUnit],
                        this.RESOURCE.sensitivity,
                        key === 'ArrowUp' ? -1 : 1
                    )
                    if (sensitivity !== null) {
                        this.$store.dispatch('emg.set-sensitivity', sensitivity)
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
            if (!event.button && !event.altKey && !event.shiftKey && !event.ctrlKey) {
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
                y: initialY,
            } = this.getPointerPosition(initialEvent)
            // We want to determine, if the user clicked the pointer down on a particular channel.
            // getChannelAtYPosition in recording requires the relative y-location from container bottom.
            const channelProps = initialEvent.shiftKey ? null : this.RESOURCE.getChannelAtYPosition(relY)
            // Check if pointer is over a channel; no need to continue if not.
            if (!initialEvent.shiftKey && !channelProps) {
                const customEv = new CustomEvent('plotmouseclick', {
                    detail: {
                        channelProps: null,
                        pointerButton: event.button,
                        pointerPosition: [initialLeft, initialY],
                        position: initialPos,
                    }
                })
                this.$emit('mouse-click', customEv)
                return
            }
            this.pointerButton = initialEvent.button
            const threshold = this.pointerDragThreshold
            let overThreshold = false
            const pointerMove = (left: number, top: number, meta?: OverlayPointerEventMeta) => {
                // Through `getPointerPosition`, so a drag in a cascade lands on the row the pointer is on.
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
            this.overlay.trackPointer(event, { move: pointerMove, up: pointerUp })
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
                    const timePos = position
                    const customEv = new CustomEvent('plotpointerup', {
                        detail: {
                            channelProps: channelProps,
                            pointerButton: 2, // Simulate right-click.
                            pointerPosition: [x, y],
                            position: timePos,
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
                const step = this.pageStep()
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
        /**
         * Is the view still the one a read was made for. The signal service answers reads in turn and may resolve one
         * long after it was asked, by which time the traces belong to another view.
         * @param start - View start the read was made for.
         * @param viewRange - Page length the read was made for.
         */
        isCurrentView (start: number, viewRange: number) {
            return start === this.RESOURCE.viewStart && viewRange === this.viewRange
        },
        /** Seconds one page turn moves the view: the whole stack in a cascade, otherwise one page. */
        pageStep () {
            return this.activeCascade()?.pageStep || this.secPerPage
        },
        /**
         * Read the current view again after a read came back empty. The signal service keeps one read in flight and
         * one waiting, and answers a waiting read it displaces with nothing, whichever component asked; the navigator
         * reading the whole recording displaces the plot's read this way. Without asking again the traces keep no data
         * until something else redraws them.
         */
        retryRead () {
            const view = `${this.RESOURCE.viewStart}|${this.viewRange}`
            if (view !== this.readRetryView) {
                this.readRetryView = view
                this.readRetries = 0
            }
            if (this.readRetries >= READ_RETRY_LIMIT) {
                Log.warn(`The signals of the view could not be read.`, this.$options.name!)
                return
            }
            this.readRetries++
            window.clearTimeout(this.readRetryTimer)
            this.readRetryTimer = window.setTimeout(() => {
                if (!this.destroyed) {
                    this.updateTraces()
                }
            }, READ_RETRY_DELAY)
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
            // Update channel labels
            if (this.SETTINGS.border.left) {
                const borderStyle = this.SETTINGS.border.left.style
                const borderWidth = this.SETTINGS.border.left.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.left.color)
                this.wrapper.style.borderLeft = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.wrapper.style.borderLeft = `none`
            }
            if (this.SETTINGS.border.right) {
                const borderStyle = this.SETTINGS.border.right.style
                const borderWidth = this.SETTINGS.border.right.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.right.color)
                this.wrapper.style.borderRight = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.wrapper.style.borderRight = `none`
            }
            if (this.SETTINGS.border.top) {
                const borderStyle = this.SETTINGS.border.top.style
                const borderWidth = this.SETTINGS.border.top.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.top.color)
                this.wrapper.style.borderTop = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.wrapper.style.borderTop = `none`
            }
            if (this.SETTINGS.border.bottom) {
                const borderStyle = this.SETTINGS.border.bottom.style
                const borderWidth = this.SETTINGS.border.bottom.width
                const borderColor = settingsColorToRgba(this.SETTINGS.border.bottom.color)
                this.wrapper.style.borderBottom = `${borderStyle} ${borderWidth}px ${borderColor}`
            } else {
                this.wrapper.style.borderBottom = `none`
            }
            if (this.signalPlot) {
                this.signalPlot.heightInSensRefUnits = this.verticalDivs
            }
        },
        /**
         * Set each cascade row's drawn span for the playback position, and redraw when that changes anything.
         *
         * Outside a sweep the stack in view is drawn whole. During one, each set draws the part `sweepRange` gives
         * it, so a blank runs ahead of the new signal over the old one in overwrite sweep, and a stack just turned
         * from stays drawn whole until the stack in view has been read.
         */
        updateCascadeReveal (cascade: BiosignalCascadeMontage) {
            const step = cascade.pageStep || 0
            const rowLength = cascade.pageLength || 0
            const sets = this.cascadeSets
            if (!this.signalPlot || !step || !rowLength || !sets.current.traces.length) {
                return
            }
            const viewStart = this.RESOURCE.viewStart
            const offset = this.RESOURCE.playbackPosition - viewStart
            const sweeping = this.cascadeSweepActive && offset >= 0 && offset < step
            const erase = sweeping && this.SETTINGS.cascade.sweep === 'overwrite'
                          ? Math.max(0, this.SETTINGS.cascade.eraseWidth)/100*rowLength
                          : 0
            const trace = sets.current.traces[0]
            const pointsPerSec = trace.pointsPerSecond
            const written = Math.round(offset*pointsPerSec)
            const state = sweeping
                          ? `${viewStart}|${written}|${erase}|${sets.current.start}|${sets.previous.start}`
                          : `full|${sets.current.start}`
            if (state === this.cascadeReveal) {
                return
            }
            this.cascadeReveal = state
            const rowCount = sets.current.traces.length
            const apply = (set: CascadeTraceSet, range: [number, number] | null) => {
                const spans = rowSpans(range, rowCount, rowLength, pointsPerSec)
                set.traces.forEach((line, i) => {
                    line.drawSpan = spans[i]
                })
            }
            if (!sweeping) {
                // The stack in view, whole; a set read for an earlier view keeps showing until the new one arrives.
                apply(sets.current, [0, step])
                apply(sets.previous, null)
            } else {
                const viewRead = sets.current.start === viewStart
                const sweep = { erase, offset, stackLength: step, viewRead, viewStart }
                apply(sets.current, sweepRange(sets.current.start, sweep))
                apply(sets.previous, sweepRange(sets.previous.start, sweep))
            }
            if (!this.newSignalData) {
                // A frame with new data is drawn by the frame loop anyway.
                this.signalPlot.update()
            }
        },
        /**
         * Read the stack in view, and in overwrite sweep the stack before it, into the cascade row traces. A read that
         * resolves after the view has moved on is dropped, since its stack is no longer the one asked for.
         */
        updateCascadeTraces (cascade: BiosignalCascadeMontage) {
            if (cascade.channels.length !== this.cascadeSets.current.traces.length) {
                // The row count changed under the traces.
                this.addCascadeTraces(cascade)
                return
            }
            const start = this.RESOURCE.viewStart
            const step = cascade.pageStep || 0
            const rowLength = cascade.pageLength
            const fill = (set: CascadeTraceSet, setStart: number) => {
                cascade.getAllSignals([setStart, setStart + this.viewRange]).then((response) => {
                    // The rows are cut at the row length of the request, so a read made before a row length change is
                    // as stale as one made for another view.
                    if (
                        !this.signalPlot || this.destroyed || !this.isCurrentView(start, this.viewRange) ||
                        this.activeCascade() !== cascade || cascade.pageLength !== rowLength
                    ) {
                        return
                    }
                    if (!response) {
                        this.retryRead()
                        return
                    }
                    this.readRetries = 0
                    for (let i=0; i<set.traces.length; i++) {
                        const line = set.traces[i]
                        const chan = cascade.channels[i]
                        line.polarity = resolveDisplayPolarity(
                            chan.displayPolarity, this.SETTINGS.displayPolarity, 'up'
                        )
                        line.scale = chan.scale || 0
                        line.sensitivity = chan.sensitivity || this.RESOURCE.sensitivity
                        // The read past the recording end comes back as zeros, so each row is cut at the end and
                        // a row wholly past it is left blank rather than drawn as a flat line.
                        const data = response.signals[i]?.data ?? new Float32Array(0)
                        const rowStart = setStart + i*(rowLength || 0)
                        const inRecording = Math.max(0, this.RESOURCE.totalDuration - rowStart)
                        const samples = Math.ceil(inRecording*(response.signals[i]?.samplingRate || 0) - 1e-6)
                        line.setData(data.subarray(0, Math.min(data.length, samples)))
                    }
                    set.start = setStart
                    this.cascadeReveal = ''
                    this.newSignalData = true
                }).catch((e: unknown) => {
                    Log.error(`Reading the cascade rows failed.`, this.$options.name!, e as Error)
                })
            }
            fill(this.cascadeSets.current, start)
            if (this.cascadeSets.previous.traces.length) {
                if (step && start - step >= 0) {
                    fill(this.cascadeSets.previous, start - step)
                } else {
                    this.cascadeSets.previous.start = NaN
                }
            }
        },
        /**
         * Update trace amplitudes and offsets to fit current plot height.
         */
        updateTraceHeights () {
            this.signalPlot?.update()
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
            if (!this.cacheHasData || !this.viewDataAvailable) {
                // Nothing to draw
                return
            }
            if (!this.updatingPlot) {
                this.updatingPlot = true
            }
            const cascade = this.activeCascade()
            if (cascade) {
                this.updateCascadeTraces(cascade)
                return
            }
            // Y-axis values for each channel
            // TODO: ampScale and sensitivity into trace properties?
            const range = [this.RESOURCE.viewStart, this.RESOURCE.viewStart + this.viewRange]
            // The method returns raw signals if no montage is set
            this.RESOURCE.getAllSignals(range).then((response) => {
                if (!this.signalPlot || this.destroyed || !this.isCurrentView(range[0], this.viewRange)) {
                    // A read for a view that has moved on is not drawn; the read for the current view follows.
                    return
                }
                if (!response) {
                    this.retryRead()
                    return
                }
                this.readRetries = 0
                // Check that component width hasn't changed
                if (this.signalPlot.width !== this.plot.offsetWidth) {
                    this.signalPlot.resetWidth()
                    if (this.pxPerSecond) {
                        // We also need to recreate the traces to fit the new signal length
                        this.addTraces()
                    }
                }
                // Either fetch raw signals or montage signals
                const chans = this.RESOURCE.activeMontage?.channels || this.RESOURCE.channels
                const useRaw = !this.RESOURCE.activeMontage
                let i = 0
                lineloop:
                for (const line of this.signalPlot.traces) {
                    while (!shouldDisplayChannel(chans[i], useRaw, this.SETTINGS)) {
                        i++
                        if (i === response.signals.length) {
                            break lineloop
                        }
                    }
                    const chan = chans[i]
                    if (!chan) {
                        i++
                        if (i === response.signals.length) {
                            break lineloop
                        }
                        continue
                    }
                    // Update properties if needed
                    const dispPol = resolveDisplayPolarity(chan.displayPolarity, this.SETTINGS.displayPolarity, 'up')
                    if (line.polarity !== dispPol) {
                        line.polarity = dispPol
                    }
                    const scale = chan.scale || 0
                    if (line.scale !== scale) {
                        line.scale = scale
                    }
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
                this.newSignalData = true
            })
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
        this.addPropertyChangeHandler(`${this.SCOPE}.cascade.sweep`, this.refreshTraces)
        // A cascade has its own number of traces, so a montage switch rebuilds them.
        this.RESOURCE.onPropertyChange('activeMontage', this.refreshTraces, this.ID)
        // The sweep runs from playback start to its stop or end; a pause holds it where it is.
        this.RESOURCE.addEventListener(EmgRecording.EVENTS.AUDIO_PLAYBACK_STARTED, () => {
            this.cascadeSweepActive = true
        }, this.ID)
        this.RESOURCE.addEventListener(EmgRecording.EVENTS.AUDIO_PLAYBACK_STOPPED, () => {
            this.cascadeSweepActive = false
        }, this.ID)
        // Trigger element resize in parent component once this component is done loading
        this.$emit('loaded')
        // Wait for the signals to be cached before loading the first frame.
        let prevStart = this.RESOURCE.signalCacheStatus[0]
        let prevEnd = this.RESOURCE.signalCacheStatus[1]
        if (prevStart !== prevEnd) {
            this.cacheHasData = true
            if (prevStart <= this.RESOURCE.viewStart && prevEnd >= this.RESOURCE.viewStart + this.viewRange) {
                this.viewDataAvailable = true
            }
        }
        /**
         * Check if the cache status has changed and if the view data is available.
         */
        const checkCacheState = () => {
            if (
                (
                    this.RESOURCE.signalCacheStatus[0] !== prevStart ||
                    this.RESOURCE.signalCacheStatus[1] !== prevEnd
                ) &&
                (
                    prevStart > this.RESOURCE.viewStart ||
                    prevEnd < this.RESOURCE.viewStart + this.viewRange
                )
            ) {
                if (!this.cacheHasData) {
                    this.cacheHasData = true
                }
                prevStart = this.RESOURCE.signalCacheStatus[0]
                prevEnd = this.RESOURCE.signalCacheStatus[1]
                if (
                    !this.viewDataAvailable
                    && prevStart <= this.RESOURCE.viewStart
                    && prevEnd >= this.RESOURCE.viewStart + this.viewRange
                ) {
                    this.viewDataAvailable = true
                    // Allow a beat for the montage worker to reach to cache status change.
                    this.$nextTick(() => {
                        this.updateTraces()
                    })
                }
            }
        }
        this.RESOURCE.onPropertyChange('signalCacheStatus', checkCacheState, this.ID)
        this.$nextTick(() => {
            this.drawPlot()
            checkCacheState()
        })
        /**
         * Animation frame processor to update the plot if necessary.
         */
        const newFrame = () => {
            if (this.RESOURCE.isAudioPlaying) {
                // Update view start to follow playback position.
                const audioPos = this.RESOURCE.playbackPosition
                const step = this.pageStep()
                if (step && audioPos >= 0 && audioPos < this.RESOURCE.totalDuration) {
                    // A cascade turns its page a moment after playback crosses into the next stack, and meanwhile draws
                    // the stack in view whole.
                    const audioPage = this.startOffset + (
                        this.activeCascade()
                        ? sweepPage(audioPos - this.startOffset, this.RESOURCE.viewStart - this.startOffset, step)
                        : stackStart(audioPos - this.startOffset, step)
                    )
                    if (audioPage !== this.RESOURCE.viewStart) {
                        this.$emit('go-to', audioPage)
                    }
                }
            }
            const cascade = this.activeCascade()
            if (cascade) {
                // Before the new-data draw below, so new data is drawn with the spans of the sweep rather than whole.
                this.updateCascadeReveal(cascade)
            }
            if (this.newSignalData) {
                this.signalPlot?.update()
                this.newSignalData = false
                this.updatingPlot = false
                // We need to update the displayed view start so that the navigator will be updated only after the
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
        window.clearTimeout(this.readRetryTimer)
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
[data-component="emg-plot"] {
    width: 100%;
    height: 100%;
    touch-action: none;
}
    .plot {
        width: 100%;
        height: 100%;
    }
</style>
