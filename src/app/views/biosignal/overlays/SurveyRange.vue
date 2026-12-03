<template>
    <div data-component="survey-range">
        <div v-if="visible" ref="band"
            class="band"
            :style="bandStyles"
            @contextmenu.prevent=""
            @pointerdown="startDrag('move', $event)"
        >
            <div class="handle start"
                :title="$t('Drag to move the start')"
                @pointerdown="startDrag('start', $event)"
            ></div>
            <div class="handle end"
                :title="$t('Drag to move the end')"
                @pointerdown="startDrag('end', $event)"
            ></div>
        </div>
    </div>
</template>

<script lang="ts">
/**
 * The channel survey's range drawn across the plot. Dragging an edge moves that end and dragging the band moves the
 * whole range, keeping its length. The range is held by the viewer; this component reports where a drag puts it,
 * continuously while the drag lasts and once more as it ends.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { defineComponent, ref, type PropType } from 'vue'
import { T } from '#i18n'
import { useStore } from 'vuex'
import { useBiosignalContext } from '#config'
import type { PointerEventOverlay } from '#app/overlays/PointerEventOverlay.vue'
import { MIN_SURVEY_LENGTH } from '#app/views/biosignal/useChannelSurvey'

type DragAnchor = 'end' | 'move' | 'start'

export default defineComponent({
    name: 'SurveyRange',
    props: {
        /** Width of the plot's left border in pixels, where the recording time starts. */
        borderLeft: {
            type: Number,
            default: 0,
        },
        /** Fill colour of the band as a CSS colour. */
        color: {
            type: String,
            required: true,
        },
        /** Colour of the band's edges, where they are dragged, as a CSS colour. */
        edgeColor: {
            type: String,
            required: true,
        },
        overlay: {
            type: Object as PropType<PointerEventOverlay>,
            required: true,
        },
        pxPerSecond: {
            type: Number,
            required: true,
        },
        /** The surveyed range in recording seconds, start before end. */
        range: {
            type: Array as PropType<number[]>,
            required: true,
        },
    },
    emits: {
        /** Where a drag puts the range; `done` is true for the last report of a drag. */
        'update': (_start: number, _end: number, _done: boolean) => true,
    },
    setup () {
        const store = useStore()
        /** Bumped when the drawn view moves, since the resource's view start is not reactive. */
        const viewVersion = ref(0)
        const band = ref<HTMLDivElement>()
        return {
            band,
            viewVersion,
            ...useBiosignalContext(store, 'SurveyRange'),
        }
    },
    computed: {
        bandStyles (): string {
            void this.viewVersion
            const left = (this.range[0] - this.RESOURCE.displayViewStart)*this.pxPerSecond + this.borderLeft
            const width = (this.range[1] - this.range[0])*this.pxPerSecond
            return [
                `background-color: ${this.color}`,
                `border-color: ${this.edgeColor}`,
                `left: ${left}px`,
                `width: ${width}px`,
            ].join(';')
        },
        /** Require at least ~2.5 mm (0.1 inches) of pointer movement to register a drag. */
        pointerDragThreshold (): number {
            return this.$store.state.INTERFACE.app.screenPPI/10
        },
        /** Does any of the range fall on the drawn page. */
        visible (): boolean {
            void this.viewVersion
            const viewStart = this.RESOURCE.displayViewStart
            const pageEnd = viewStart + this.overlay.getOffsetWidth()/(this.pxPerSecond || 1)
            return this.range[1] > viewStart && this.range[0] < pageEnd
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
         * Start dragging an end of the range, or the whole range.
         * @param anchor - What the drag moves.
         * @param event - The pointer-down event on the band or a handle.
         */
        startDrag (anchor: DragAnchor, event: PointerEvent) {
            if (event.button !== 0) {
                return
            }
            // A press on a handle is not also a press on the band.
            event.stopPropagation()
            const total = this.RESOURCE.totalDuration
            const [start, end] = this.range
            const length = end - start
            let overThreshold = false
            /** The range a pointer at `left` pixels from the overlay's left edge puts in place. */
            const rangeAt = (left: number, initialX: number): [number, number] => {
                const shift = (left - initialX)/this.pxPerSecond
                if (anchor === 'move') {
                    const newStart = Math.min(Math.max(start + shift, 0), Math.max(total - length, 0))
                    return [newStart, newStart + length]
                }
                if (anchor === 'start') {
                    return [Math.min(Math.max(start + shift, 0), end - MIN_SURVEY_LENGTH), end]
                }
                return [start, Math.max(Math.min(end + shift, total), start + MIN_SURVEY_LENGTH)]
            }
            const move = (left: number, _top: number, meta: { initialX: number }) => {
                if (!overThreshold) {
                    if (Math.abs(left - meta.initialX) < this.pointerDragThreshold) {
                        return
                    }
                    overThreshold = true
                }
                const [a, b] = rangeAt(left, meta.initialX)
                this.$emit('update', a, b, false)
            }
            const up = (left: number, _top: number, meta: { initialX: number }) => {
                if (overThreshold) {
                    const [a, b] = rangeAt(left, meta.initialX)
                    this.$emit('update', a, b, true)
                }
            }
            // Only the band takes pointer events back when tracking ends; the layer around it never does.
            this.overlay.trackPointer(event, { move, up }, ...(this.band ? [this.band] : []))
            this.overlay.style.cursor = anchor === 'move' ? 'grabbing' : 'ew-resize'
        },
        viewChanged () {
            this.viewVersion++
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
        this.RESOURCE.onPropertyChange('displayViewStart', this.viewChanged, this.ID)
    },
    beforeUnmount () {
        this.RESOURCE.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
[data-component="survey-range"] {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
}
    .band {
        position: absolute;
        top: 0;
        bottom: 0;
        box-sizing: border-box;
        border-style: none solid;
        border-width: 0 1px;
        cursor: grab;
        pointer-events: auto;
    }
    .handle {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 9px;
        cursor: ew-resize;
    }
    .handle.start {
        left: -5px;
    }
    .handle.end {
        right: -5px;
    }
</style>
