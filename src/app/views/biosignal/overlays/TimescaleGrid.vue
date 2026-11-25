<template>
    <div data-component="timescale-grid" ref="component">
        <svg ref="grid"
            :height="height"
            preserve-aspect-ratio="none"
            :width="width"
            :viewBox="`0 0 ${width} ${height}`"
        >
            <line v-for="(yPos, idx) of isoelLines" :key="`grid-isoel-${idx}`"
                x1="0" :x2="width" :y1="yPos" :y2="yPos"
                :stroke="settingsColorToRgba(SETTINGS.isoelLine.color)"
                :stroke-width="SETTINGS.isoelLine.width"
                fill="none"
            />
            <line v-for="(xPos, idx) of majorLines" :key="`grid-major-${idx}`"
                :x1="xPos" :x2="xPos" y1="0" :y2="height"
                fill="none"
                shape-rendering="crispEdges"
                :stroke="settingsColorToRgba(SETTINGS.grid.major.color)"
                :stroke-width="SETTINGS.grid.major.width"
            />
            <line v-for="(xPos, idx) of minorLines" :key="`grid-minor-${idx}`"
                :x1="xPos" :x2="xPos" y1="0" :y2="height"
                fill="none"
                shape-rendering="crispEdges"
                :stroke="settingsColorToRgba(SETTINGS.grid.minor.color)"
                :stroke-width="SETTINGS.grid.minor.width"
            />
        </svg>
    </div>
</template>

<script lang="ts">
import { defineComponent, PropType, Ref, ref } from "vue"
import { T } from "#i18n"
import { settingsColorToRgba } from "@epicurrents/core/util"
import { useStore } from "vuex"
import { useBiosignalContext } from "#config"

export default defineComponent({
    name: 'TimescaleGrid',
    props: {
        /**
         * The time grid as `[page length, step]` pairs in seconds in ascending order of page length: from that page
         * length up, a major line falls every `step` seconds. With none, or below the first, it falls every second.
         */
        gridSteps: {
            type: Array as PropType<[number, number][]>,
            default: () => [],
        },
        pxPerSecond: {
            type: Number,
            default: 0,
        },
        viewerSize: {
            type: Array as PropType<number[]>,
            required: true,
        },
    },
    setup (props) {
        const store = useStore()
        const height = ref(props.viewerSize[1])
        const isoelLines = ref([] as number[])
        const majorLines = ref([] as number[])
        const minorLines = ref([] as number[])
        const width = ref(props.viewerSize[0])
        // DOM
        const component = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        return {
            height,
            isoelLines,
            majorLines,
            minorLines,
            width,
            // DOM
            component,
            // Imported methods
            settingsColorToRgba,
            ...useBiosignalContext(store, 'TimescaleGrid')
        }
    },
    watch: {
        gridSteps () {
            this.drawGrid()
        },
        pxPerSecond () {
            this.drawGrid()
        },
        viewerSize (value: number[]) {
            if (value[1] === this.height && value[0] <= this.width) {
                return
            }
            this.resize()
        }
    },
    computed: {
        widthPx (): string {
            return this.width + 'px'
        }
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
        drawGrid () {
            if (!this.pxPerSecond) {
                return
            }
            this.isoelLines.splice(0)
            if (this.SETTINGS.isoelLine.show) {
                for (const chan of this.RESOURCE.visibleChannels) {
                    this.isoelLines.push((1 - chan.offset.baseline)*this.height)
                }
            }
            // Major lines every grid step and minor lines at a fifth of it, placed by index so that a long step does
            // not accumulate rounding error across the page. On a page of fixed seconds the step is rarely a whole
            // number of pixels, so each line is snapped to the pixel grid to stay sharp, and the spacing varies by a
            // pixel instead.
            // The plot's current width, which `width` exceeds after the plot has narrowed.
            const pageWidth = this.viewerSize[0]
            const majorPx = this.pxPerSecond*this.gridStep()
            const minorPx = majorPx/5
            this.majorLines.splice(0)
            if (this.SETTINGS.grid.major.show) {
                for (let i=1; i*majorPx<pageWidth; i++) {
                    this.majorLines.push(this.crisp(i*majorPx, this.SETTINGS.grid.major.width))
                }
            }
            this.minorLines.splice(0)
            if (this.SETTINGS.grid.minor.show) {
                for (let i=1; i*minorPx<pageWidth; i++) {
                    if (i%5) {
                        this.minorLines.push(this.crisp(i*minorPx, this.SETTINGS.grid.minor.width))
                    }
                }
            }
        },
        /**
         * `x` snapped to where a vertical line `lineWidth` pixels wide covers whole pixels: a pixel boundary for an
         * even width and a pixel centre for an odd one.
         */
        crisp (x: number, lineWidth: number) {
            return Math.round(lineWidth) % 2 ? Math.floor(x) + 0.5 : Math.round(x)
        },
        /**
         * Seconds between major grid lines: the step of the last pair in `gridSteps` whose page length the page in view
         * reaches, and one second when it reaches none.
         */
        gridStep () {
            const steps = this.gridSteps
            // The plot's current width, not `width`, which the grid keeps at its widest so it never has to shrink. A
            // small tolerance, since the page length is derived from pixels and 30 s per page may read 29.9999.
            const pageLength = this.viewerSize[0]/this.pxPerSecond + 1e-6
            let step = 1
            for (const [fromLength, stepSeconds] of steps) {
                if (pageLength >= fromLength && stepSeconds > 0) {
                    step = stepSeconds
                }
            }
            return step
        },
        resize () {
            this.width = this.viewerSize[0]
            this.height = this.viewerSize[1]
            this.drawGrid()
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
        // Listen to setting changes.
        this.addPropertyChangeHandler('app.screenPPI', this.drawGrid)
        this.addPropertyChangeHandler(`${this.SCOPE}.grid`, this.drawGrid)
        this.addPropertyChangeHandler(`${this.SCOPE}.isoelLine`, this.drawGrid)
        // Listen to recording property changes.
        this.RESOURCE.onPropertyChange('activeMontage', () => {
            if (this.SETTINGS.isoelLine.show) {
                this.drawGrid()
            }
        }, this.ID)
        // We need to allow the split panel component in viewer to draw.
        requestAnimationFrame(() => {
            this.resize()
        })
    },
    beforeUnmount () {
        this.RESOURCE.removeAllEventListeners(this.ID)
        this.removePropertyChangeHandlers()
    }
})
</script>

<style scoped>
[data-component="timescale-grid"] {
    position: absolute;
    bottom: 0;
    left: 0;
    top: 0;
    width: v-bind(widthPx);
}
</style>
