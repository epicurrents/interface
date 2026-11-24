<template>
    <div data-component="vertical-cursors" ref="component">
        <div v-for="(cursor, idx) of cursors" :key="`vertical-cursor-${idx}`"
            :ref="cursorRef"
            class="cursor"
            :style="cursor.style"
            @pointerdown.prevent="handleCursorPointerdown($event, idx)"
        >
            <div :style="cursorLineStyles"></div>
        </div>
        <div v-if="displayMainCursor"
            class="cursor"
            ref="mainCursor"
            @pointerdown.prevent="handleCursorPointerdown($event)"
        >
            <div :style="mainCursorStyles"></div>
            <div v-if="rowBand"
                class="cascade-row-line"
                :style="cascadeRowLineStyles"
            ></div>
        </div>
    </div>
</template>

<script lang="ts">
import { defineComponent, PropType, reactive, Ref, ref } from "vue"
import { T } from "#i18n"
import { BiosignalCascadeMontage, BiosignalChannelMarker, BiosignalCursor } from "@epicurrents/core/types"
import { settingsColorToRgba } from "@epicurrents/core/util"
import { useStore } from "vuex"
import { useBiosignalContext } from "#config"
import type { OverlayPointerEventMeta, PointerEventOverlay } from "#app/overlays/PointerEventOverlay.vue"
import { cascadeRowBands, rowAtY, type RowBand } from "#app/views/biosignal/cascadeRows"
import { Log } from "scoped-event-log"

const CURSOR_MARGIN = 6
/** Opacity of the main cursor over the cascade rows other than the one it reads its time on. */
const OTHER_ROWS_OPACITY = 0.35

export default defineComponent({
    name: 'VerticalCursors',
    props: {
        /**
         * The active cascade, when the view is one. The main cursor's time is then read on one row, the one the pointer
         * is over while it is dragged, and the cursor is drawn at full strength on that row and faintly on the others.
         */
        cascade: {
            type: Object as PropType<BiosignalCascadeMontage | null>,
            default: null,
        },
        displayMainCursor: {
            type: Boolean,
            default: true,
        },
        overlay: {
            type: Object as PropType<PointerEventOverlay>,
            required: true,
        },
        pxPerSecond: {
            type: Number,
            required: true,
        },
        viewRange: {
            type: Number,
            required: true,
        },
    },
    setup () {
        const store = useStore()
        const cursors = ref([]) as Ref<BiosignalCursor[]>
        const cursorRow = ref(0)
        const cursorsDraggable = ref(true)
        const dragging = ref(false)
        const mainCursorMoved = ref(false)
        const mainCursorPos = ref(0)
        const markers = reactive([] as BiosignalChannelMarker[][])
        const rowBand = ref(null as RowBand | null)
        // Template refs
        const component = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const cursorDivs = ref([]) as Ref<HTMLDivElement[]>
        const mainCursor = ref<HTMLDivElement>() as Ref<HTMLDivElement|null>
        // Pointer interaction handlers
        const pointerLeaveHandlers = ref([] as ((event: PointerEvent) => any)[])
        // Unsubscribe from store mutations
        const unsubscribe = ref(null as (() => void) | null)
        return {
            cursorRow,
            cursors,
            cursorsDraggable,
            dragging,
            mainCursorMoved,
            mainCursorPos,
            markers,
            rowBand,
            // Template refs
            component,
            cursorDivs,
            mainCursor,
            // Handlers
            pointerLeaveHandlers,
            // Imported methods
            settingsColorToRgba,
            // Scope
            ...useBiosignalContext(store, 'VerticalCursors'),
            // Unsubscribers
            unsubscribe,
        }
    },
    watch: {
        cascade () {
            this.updateCursors()
        },
        viewRange () {
            this.updateCursors()
        },
    },
    computed: {
        cascadeRowLineStyles (): string {
            if (!this.rowBand) {
                return ''
            }
            const styles = [
                `top: ${this.rowBand.top}px`,
                `height: ${this.rowBand.height}px`,
                `width: ${this.SETTINGS.cursor.main.width}px`,
                `background-color: ${settingsColorToRgba(this.SETTINGS.cursor.main.color)}`,
            ]
            return styles.join(';')
        },
        cursorHorizontalPadding (): string {
            return `${CURSOR_MARGIN}px`
        },
        cursorLeftPosition (): string {
            return `-${this.cursorHorizontalPadding}`
        },
        cursorLineStyles (): string {
            const styles = [
                `width: ${this.SETTINGS.cursor.active.width}px`,
                `background-color: ${settingsColorToRgba(this.SETTINGS.cursor.active.color)}`,
            ]
            return styles.join(';')
        },
        cursorStyles (): string {
            return `width: ${2*CURSOR_MARGIN + this.SETTINGS.cursor.active.width}px;` +
                   `pointer-events: ${this.cursorsDraggable ? 'auto' : 'none'};`
        },
        mainCursorStyles (): string {
            const styles = [
                `width: ${this.SETTINGS.cursor.main.width}px`,
                `background-color: ${settingsColorToRgba(this.SETTINGS.cursor.main.color)}`,
            ]
            if (this.rowBand) {
                styles.push(`opacity: ${OTHER_ROWS_OPACITY}`)
            }
            return styles.join(';')
        },
        /** Seconds the main cursor can reach from the view start: the whole stack in a cascade, else the page. */
        visibleReach (): number {
            return this.cascade?.pageStep || this.viewRange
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
        addPointerLeaveHandler (handler: (event?: PointerEvent) => void) {
            this.pointerLeaveHandlers.push(handler)
        },
        cursorRef (el: any) {
            if (el) {
                this.cursorDivs.push(el)
            }
        },
        disable () {
            if (this.mainCursor) {
                this.mainCursor.style.pointerEvents = 'none'
            }
            this.cursorsDraggable = false
        },
        enable () {
            if (this.mainCursor) {
                this.mainCursor.style.pointerEvents = 'auto'
            }
            this.cursorsDraggable = true
        },
        /**
         * Handle pointer down event on any of the cursors.
         */
        handleCursorPointerdown (event: PointerEvent, idx?: number) {
            if (idx !== undefined) {
                // One of the vertical cursors.
                const cursor = this.cursors[idx]
                const cursorDiv = this.cursorDivs[idx]
                const pointerMove = (left: number, _top: number, meta: OverlayPointerEventMeta) => {
                    cursor.setValue((left - meta.initialX) / this.pxPerSecond)
                    cursorDiv.style.left = `${cursor.position * this.pxPerSecond - CURSOR_MARGIN}px`
                }
                this.overlay.trackPointer(event, { move: pointerMove })
            } else if (this.displayMainCursor && this.mainCursor) {
                // Main cursor. Signal the grab so a consumer can react (e.g. stop media playback before a drag).
                this.$emit('main-cursor-grab')
                // In a cascade the cursor follows the pointer from row to row, so the row is read from the pointer's
                // height in this component, which need not share its top with the overlay.
                const originY = this.component.getBoundingClientRect().top
                if (this.cascade) {
                    this.cursorRow = this.rowAtPointer(event.clientY - originY)
                }
                const pointerMove = (left: number, _top: number, meta: OverlayPointerEventMeta) => {
                    if (this.cascade && meta.event) {
                        this.cursorRow = this.rowAtPointer(meta.event.clientY - originY)
                    }
                    const rowStart = this.rowStart()
                    const rangeFromEnd = this.RESOURCE.totalDuration - rowStart
                    // Clamp to the data end and keep the line's right edge inside the
                    // viewport — by its real width (cursor.main.width), matching the
                    // updateCursors clamp — so it never drags down to a hard-to-grab
                    // sliver at the right boundary.
                    const leftPos = Math.min(
                        Math.max(left, 0),
                        rangeFromEnd * this.pxPerSecond,
                        this.viewRange * this.pxPerSecond - this.SETTINGS.cursor.main.width
                    )
                    if (leftPos <= CURSOR_MARGIN && this.cursorRow === 0) {
                        // Treat cursor as returned to start position.
                        this.mainCursorMoved = false
                    } else {
                        this.mainCursorMoved = true
                    }
                    this.mainCursor!.style.left = `${leftPos - CURSOR_MARGIN}px`
                    this.mainCursorPos = rowStart + leftPos / this.pxPerSecond
                    this.updateRowBand()
                    this.$emit('main-cursor-position', this.mainCursorPos)
                }
                this.overlay.trackPointer(event, { move: pointerMove })
            }
        },
        /**
         * Handle pointer leave events by executing and removing the appropriate the handlers.
         */
        handlePointerLeave (event: PointerEvent) {
            // Run all appropriate pointerleave handlers
            while (this.pointerLeaveHandlers.length) {
                // Remove handlers from the list and execute them
                const evHandler = this.pointerLeaveHandlers.shift()
                // Check that element still exists
                if (evHandler) {
                    evHandler(event)
                }
            }
        },
        removePointerLeaveHandler (handler: (event?: PointerEvent) => void) {
            for (let i=0; i<this.pointerLeaveHandlers.length; i++) {
                if (this.pointerLeaveHandlers[i] === handler) {
                    this.pointerLeaveHandlers.splice(i, 1)
                }
            }
        },
        setCursorPos (pos: number, idx?: number) {
            if (idx === undefined || idx < 0) {
                if (!this.displayMainCursor) {
                    // No main cursor, do nothing.
                    Log.warn(`Cannot set cursor position, main cursor is disabled.`, this.$options.name!)
                    return
                }
                // Set main cursor position, clamped to the visible page (and the
                // recording end). A programmatic update — e.g. the media-playback
                // follow loop reaching the end of the data — would otherwise land
                // past the right edge, where updateCursors resets it to viewStart
                // and it vanishes off the left. This mirrors the bound the drag
                // handler applies.
                const maxPos = Math.min(
                    this.RESOURCE.viewStart + this.visibleReach,
                    this.RESOURCE.totalDuration
                )
                this.mainCursorMoved = true
                this.mainCursorPos = Math.min(Math.max(pos, this.RESOURCE.viewStart), maxPos)
                this.$emit('main-cursor-position', this.mainCursorPos)
            } else if (this.RESOURCE.cursors.length > idx) {
                // Set vertical cursor position
                const cursor = this.RESOURCE.cursors[idx]
                cursor.setPosition(pos)
            }
            this.updateCursors()
        },
        /**
         * The cascade row at a height in pixels from the top of this component, up to the last row the recording
         * reaches: the rows after it hold no time to place the cursor at.
         */
        rowAtPointer (y: number) {
            const row = rowAtY(this.rowBands(), y)
            const last = this.cascade?.getRowAtTime(this.RESOURCE.totalDuration - 1e-9) ?? -1
            return last < 0 ? row : Math.min(row, last)
        },
        /** The band of each cascade row in this component, or none outside a cascade. */
        rowBands () {
            if (!this.cascade) {
                return []
            }
            return cascadeRowBands(this.cascade.channels.map(c => c.offset), this.component.clientHeight)
        },
        /**
         * The row of a cascade that the main cursor's time falls on. The row the cursor already reads is kept while the
         * time lies on it, including at its end, which is also the start of the next row.
         */
        rowOfTime (time: number) {
            if (!this.cascade) {
                return 0
            }
            const current = this.cascade.getRowTimeRange(this.cursorRow)
            if (current && time >= current[0] && time <= current[1]) {
                return this.cursorRow
            }
            const row = this.cascade.getRowAtTime(time)
            return row < 0 ? Math.max(this.cascade.rowCount - 1, 0) : row
        },
        /** Recording time at the left edge of the row the main cursor reads its time on. */
        rowStart () {
            return this.cascade?.getRowTimeRange(this.cursorRow)?.[0] ?? this.RESOURCE.viewStart
        },
        /** Place the full-strength stretch of the main cursor on its cascade row, or remove it outside a cascade. */
        updateRowBand () {
            this.rowBand = this.cascade ? this.rowBands()[this.cursorRow] ?? null : null
        },
        updateCursors () {
            if (this.displayMainCursor && this.mainCursor) {
                if (
                    this.RESOURCE.viewStart + this.visibleReach < this.mainCursorPos
                    || this.RESOURCE.viewStart > this.mainCursorPos
                ) {
                    // Cursor falls outside the current view range, reset it.
                    this.mainCursorPos = this.RESOURCE.viewStart
                    this.mainCursorMoved = false
                    this.$emit('main-cursor-position', this.mainCursorPos)
                } else if (!this.mainCursorMoved) {
                    // If the main cursor has not been moved, keep it at the start of the view range.
                    this.mainCursorPos = this.RESOURCE.viewStart
                    this.$emit('main-cursor-position', this.mainCursorPos)
                }
                this.cursorRow = this.rowOfTime(this.mainCursorPos)
                this.updateRowBand()
                // The main cursor must stay visible while it is enabled. A line on
                // (or past) the right boundary is clipped/pruned out of sight, so
                // hard-clamp it so its right edge sits flush at the viewport edge —
                // by the actual line width (cursor.main.width), not the wider drag
                // hit-area margin, so no gap is left. Covers the media follow loop
                // running to the data end. The left side is clamped at 0 only
                // defensively (the start-of-page position is kept).
                const lineX = Math.min(
                    Math.max((this.mainCursorPos - this.rowStart()) * this.pxPerSecond, 0),
                    this.viewRange * this.pxPerSecond - this.SETTINGS.cursor.main.width
                )
                this.mainCursor.style.left = `${lineX - CURSOR_MARGIN}px`
            } else {
                this.mainCursorPos = 0
            }
            this.cursors.splice(0)
            let i = 0
            for (const cursor of this.RESOURCE.cursors) {
                if (cursor.position > this.viewRange) {
                    // Don't render cursor outside the viewport
                    continue
                }
                //const cursIdx = i
                const newCursor = {
                    id: cursor.id,
                    active: cursor.active,
                    label: cursor.label,
                    dragging: false,
                    position: cursor.position,
                    style: `left:${cursor.position * this.pxPerSecond - CURSOR_MARGIN}px;${this.cursorStyles};`,
                    value: cursor.value,
                    setPosition: (position: number) =>  {
                        cursor.position = position
                        newCursor.position = position
                        newCursor.style = `left:${
                            newCursor.position * this.pxPerSecond - CURSOR_MARGIN
                        }px;${this.cursorStyles}`
                        this.$emit('cursors-updated')
                    },
                    setValue: (value: number) => {
                        cursor.value = value
                        newCursor.value = value
                        // Check and update cursor order if needed
                        newCursor.setPosition(value)
                        this.RESOURCE.cursors.sort((a, b) => a.value - b.value)
                    },
                }
                this.cursors.push(newCursor)
                i++
            }
        }
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        this.updateCursors()
        // Add property update handlers
        this.RESOURCE.onPropertyChange('displayViewStart', this.updateCursors, this.ID)
    },
    beforeUnmount () {
        // Remove property update handlers
        this.RESOURCE.removeAllEventListeners(this.ID)
    }
})
</script>

<style scoped>
[data-component="vertical-cursors"] {
    position: absolute;
    inset: 0;
    pointer-events: none;
}
    .cursor {
        position: absolute;
        top: 0;
        left: v-bind(cursorLeftPosition);
        bottom: 0;
        padding: 0 v-bind(cursorHorizontalPadding);
        cursor: pointer;
        pointer-events: auto;
        touch-action: none;
        z-index: 1;
    }
        .cursor > div {
            height: 100%;
        }
        .cursor > .cascade-row-line {
            position: absolute;
            left: v-bind(cursorHorizontalPadding);
        }
</style>
