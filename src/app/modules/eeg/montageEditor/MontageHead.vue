<template>
    <svg data-component="montage-head"
        :aria-label="$t('Head model')"
        :class="{ compact }"
        role="group"
        viewBox="-1.32 -1.32 2.64 2.64"
    >
        <defs>
            <marker v-for="color in LINK_COLORS" :id="`${ID}-arrow-${color}`" :key="`${ID}-arrow-${color}`"
                markerHeight="5"
                markerWidth="5"
                orient="auto-start-reverse"
                refX="9"
                refY="5"
                viewBox="0 0 10 10"
            >
                <path :class="['arrow-head', color]" d="M 0 0 L 10 5 L 0 10 z"></path>
            </marker>
        </defs>
        <path class="outline" d="M -0.12 -1.04 L 0 -1.2 L 0.12 -1.04"></path>
        <path class="outline" d="M -1.04 -0.14 Q -1.16 0 -1.04 0.14"></path>
        <path class="outline" d="M 1.04 -0.14 Q 1.16 0 1.04 0.14"></path>
        <circle class="outline" cx="0" cy="0" r="1.04"></circle>
        <line v-for="(link, idx) in drawnLinks" :key="`${ID}-link-${idx}`"
            :class="['link', link.kind, link.color, { dashed: link.dashed }]"
            :marker-end="link.kind === 'bipolar' ? `url(#${ID}-arrow-${link.color})` : undefined"
            :x1="link.from.x"
            :x2="link.to.x"
            :y1="link.from.y"
            :y2="link.to.y"
        ></line>
        <g v-for="electrode in placed" :key="`${ID}-electrode-${electrode.name}`"
            :aria-label="electrode.label"
            :aria-pressed="marks[electrode.name]?.includes('selected') ? 'true' : 'false'"
            :class="['electrode', ...(marks[electrode.name] || [])]"
            role="button"
            :tabindex="compact ? -1 : 0"
            :transform="`translate(${electrode.x} ${electrode.y})`"
            @click="select(electrode.name)"
            @keydown.enter.prevent="select(electrode.name)"
            @keydown.space.prevent="select(electrode.name)"
        >
            <circle :r="compact ? 0.06 : 0.085"></circle>
            <text v-if="!compact" dy="0.03">{{ electrode.label }}</text>
        </g>
    </svg>
</template>

<script lang="ts">
/**
 * A top-down head with the electrodes of a setup, on the projection the topogram uses, so that an electrode sits
 * where a topogram of the same recording draws it. Electrodes can be marked, derivations drawn as links between them,
 * and a click or Enter on an electrode is emitted as `select`.
 */
import { defineComponent, PropType } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import { useEegContext } from "../"
import { getElectrodePosition, projectToHeadDisc } from "@epicurrents/eeg-module"

/** An electrode to show. */
export type HeadElectrode = { label: string, name: string }
/** Colours a link can be drawn in, blue when none is given. */
const LINK_COLORS = ['blue', 'green', 'red'] as const
/** Colour of a link. */
export type HeadLinkColor = typeof LINK_COLORS[number]
/**
 * A link to draw between two electrodes: a bipolar derivation, or an electrode a reference is averaged from. A dashed
 * link stands for a derivation that follows another, such as the mirror image of a chain on the other side.
 */
export type HeadLink = {
    color?: HeadLinkColor
    dashed?: boolean
    from: string
    kind: 'bipolar' | 'reference'
    to: string
}

export default defineComponent({
    name: 'MontageHead',
    props: {
        /** Draw a small, non-interactive head, such as a thumbnail. */
        compact: {
            type: Boolean,
            default: false,
        },
        electrodes: {
            type: Array as PropType<HeadElectrode[]>,
            required: true,
        },
        links: {
            type: Array as PropType<HeadLink[]>,
            default: () => [],
        },
        /** Classes to mark electrodes with, by electrode name. */
        marks: {
            type: Object as PropType<Record<string, string[]>>,
            default: () => ({}),
        },
    },
    emits: ['select'],
    setup () {
        const store = useStore()
        return {
            LINK_COLORS,
            ...useEegContext(store, 'MontageHead'),
        }
    },
    computed: {
        /** The electrodes with a known position, in the head's coordinates: right is right, the nose is up. */
        placed (): (HeadElectrode & { x: number, y: number })[] {
            const known = this.electrodes
                .map(e => ({ electrode: e, position: getElectrodePosition(e.label || e.name) }))
                .filter(k => k.position !== null)
            const disc = projectToHeadDisc(known.map(k => k.position!))
            return known.map((k, i) => ({ ...k.electrode, x: disc[i].x, y: -disc[i].y }))
        },
        drawnLinks (): {
            color: HeadLinkColor,
            dashed: boolean,
            from: { x: number, y: number },
            kind: string,
            to: { x: number, y: number },
        }[] {
            const at = new Map(this.placed.map(e => [e.name, e]))
            const shorten = 0.1
            return this.links.flatMap(link => {
                const from = at.get(link.from)
                const to = at.get(link.to)
                if (!from || !to) {
                    return []
                }
                // Stop the line at the edge of the reference's marker, so an arrowhead is not hidden under it.
                const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
                const end = link.kind === 'bipolar' ? Math.max(0, length - shorten)/length : 1
                return [{
                    color: link.color ?? 'blue',
                    dashed: !!link.dashed,
                    from: { x: from.x, y: from.y },
                    kind: link.kind,
                    to: { x: from.x + (to.x - from.x)*end, y: from.y + (to.y - from.y)*end },
                }]
            })
        },
    },
    methods: {
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        select (name: string) {
            if (!this.compact) {
                this.$emit('select', name)
            }
        },
    },
    beforeMount () {
        this.$store.dispatch('add-component-styles', { component: this.$options.name, styles: this.$options.__scopeId })
    },
})
</script>

<style scoped>
[data-component="montage-head"] {
    display: block;
    width: 100%;
    height: 100%;
    user-select: none;
}
.outline {
    fill: none;
    stroke: var(--epicv-border);
    stroke-width: 0.012;
}
.link {
    stroke: var(--wa-color-brand-fill-loud);
    stroke-width: 0.02;
}
    .link.green {
        stroke: var(--wa-color-success-fill-loud);
    }
    .link.red {
        stroke: var(--wa-color-danger-fill-loud);
    }
    .link.dashed {
        stroke-dasharray: 0.045 0.03;
    }
    .link.reference {
        stroke: var(--wa-color-neutral-fill-quiet);
        stroke-dasharray: 0.03 0.03;
    }
.arrow-head {
    fill: var(--wa-color-brand-fill-loud);
}
    .arrow-head.green {
        fill: var(--wa-color-success-fill-loud);
    }
    .arrow-head.red {
        fill: var(--wa-color-danger-fill-loud);
    }
.electrode {
    cursor: pointer;
    outline: none;
}
    .compact .electrode {
        cursor: default;
    }
    .electrode circle {
        fill: var(--wa-color-surface-raised);
        stroke: var(--epicv-border);
        stroke-width: 0.012;
    }
    .electrode text {
        fill: var(--epicv-text-main);
        font-size: 0.075px;
        pointer-events: none;
        text-anchor: middle;
    }
    .electrode:focus-visible circle {
        stroke: var(--wa-color-brand-fill-loud);
        stroke-width: 0.025;
    }
    .electrode.used circle {
        fill: var(--wa-color-brand-fill-quiet);
    }
    .electrode.in-average circle {
        fill: var(--wa-color-success-fill-quiet);
    }
    .electrode.left-out circle {
        fill: var(--wa-color-surface-lowered);
        stroke-dasharray: 0.02 0.02;
    }
    .electrode.notice circle {
        stroke: var(--wa-color-warning-fill-loud);
        stroke-width: 0.03;
    }
    .electrode.neighbour circle {
        fill: var(--wa-color-neutral-fill-quiet);
    }
    .electrode.pending circle,
    .electrode.selected circle {
        fill: var(--wa-color-brand-fill-loud);
    }
    .electrode.pending text,
    .electrode.selected text {
        fill: var(--wa-color-brand-on-loud);
    }
</style>
