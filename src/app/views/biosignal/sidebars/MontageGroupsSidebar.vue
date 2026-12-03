<template>
    <div data-component="montage-groups-sidebar">
        <div class="title">{{ $t('Channel groups') }}</div>
        <div v-if="!rows.length" class="placeholder">
            {{ $t('The active montage has no channel groups.') }}
        </div>
        <template v-else>
            <wa-scroller orientation="vertical">
                <div v-for="row of rows" :key="row.name" class="row">
                    <div class="label">{{ row.label }}</div>
                    <wa-switch v-for="side of row.sides" :key="`${side.laterality}-${rowsVersion}`"
                        :checked="side.enabled"
                        :disabled="pending"
                        size="s"
                        @change="groupSwitched(row.name, side.laterality, $event)"
                    >{{ sideLabel(side.laterality, row.sides.length) }}</wa-switch>
                </div>
            </wa-scroller>
            <div class="actions">
                <wa-button appearance="plain" :disabled="allShown || pending" size="s" @click="showAll">
                    {{ $t('Show all groups') }}
                </wa-button>
            </div>
        </template>
    </div>
</template>

<script lang="ts">
/**
 * Sidebar listing the channel groups of the active montage, where the reader shows and hides them. The two sides of a
 * homologous pair share a row, their switches in the montage's side order. A montage built from a flat template has no
 * groups, and the sidebar says so. A change rebuilds the montage's channels, so the switches wait for one to finish
 * before they take the next.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */
import { defineComponent, ref } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import { useBiosignalContext } from "#config"
import type { BiosignalLaterality, BiosignalMontage } from "@epicurrents/core/types"
import { Log } from "scoped-event-log"

/** A row of the sidebar: a group, or the two groups of a pair. */
type GroupRow = {
    label: string
    name: string
    sides: { enabled: boolean, laterality: BiosignalLaterality }[]
}

export default defineComponent({
    name: 'MontageGroupsSidebar',
    setup () {
        const context = useBiosignalContext(useStore())
        // A change the montage is still carrying out.
        const pending = ref(false)
        const rows = ref([] as GroupRow[])
        // A switch the reader moved keeps its own state while its binding stays the same, as it does when a change is
        // refused, so the switches are made anew each time the rows are read.
        const rowsVersion = ref(0)
        return {
            pending,
            rows,
            rowsVersion,
            ...context,
        }
    },
    computed: {
        allShown (): boolean {
            return this.rows.every(row => row.sides.every(side => side.enabled))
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
        groupSwitched (name: string, laterality: BiosignalLaterality, event: Event) {
            const montage = this.RESOURCE.activeMontage
            if (this.pending || !montage) {
                // The switch moved anyway, so the rows are read back to put it where the montage has it.
                this.updateRows()
                return
            }
            const enabled = (event.target as HTMLInputElement).checked
            const side = laterality === 's' || laterality === 'd' ? laterality : undefined
            this.pending = true
            montage.setGroupEnabled(name, enabled, side).catch((e: unknown) => {
                Log.error(`Showing or hiding the channel group '${name}' failed.`, this.$options.name!,
                          e instanceof Error ? e : new Error(String(e)))
            }).finally(() => {
                this.pending = false
                // A refused change leaves the switch where the reader put it, so the rows are read back either way.
                this.updateRows()
            })
        },
        montageChanged () {
            this.watchMontage(this.RESOURCE.activeMontage)
            this.updateRows()
        },
        showAll () {
            const montage = this.RESOURCE.activeMontage
            if (this.pending || !montage) {
                return
            }
            this.pending = true
            montage.resetGroups().catch((e: unknown) => {
                Log.error(`Showing every channel group failed.`, this.$options.name!,
                          e instanceof Error ? e : new Error(String(e)))
            }).finally(() => {
                this.pending = false
            })
        },
        /** The text of a group's switch: its side when it is one of a pair, nothing otherwise. */
        sideLabel (laterality: BiosignalLaterality, sides: number) {
            if (sides < 2) {
                return ''
            }
            return laterality === 's' ? this.$t('Left') : this.$t('Right')
        },
        updateRows () {
            const rows = [] as GroupRow[]
            for (const group of this.RESOURCE.activeMontage?.groups ?? []) {
                const side = { enabled: group.enabled, laterality: group.laterality }
                const paired = rows.find(row => row.name === group.name)
                if (paired) {
                    paired.sides.push(side)
                } else {
                    rows.push({ label: this.$t(group.label), name: group.name, sides: [side] })
                }
            }
            this.rows = rows
            this.rowsVersion++
        },
        watchMontage (montage: BiosignalMontage | null) {
            montage?.onPropertyChange(['groups', 'sideOrder'], this.updateRows, this.ID)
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
        this.RESOURCE.onPropertyChange('activeMontage', this.montageChanged, this.ID)
        this.montageChanged()
    },
    beforeUnmount () {
        this.RESOURCE.removeAllEventListeners(this.ID)
        this.RESOURCE.activeMontage?.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
[data-component="montage-groups-sidebar"] {
    background-color: var(--epicv-background);
    border-left: 1px solid var(--epicv-border-faint);
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    padding: 0.5rem;
    position: relative;
}
.title {
    font-size: 1.25rem;
    height: 2rem;
    line-height: 2rem;
    margin-bottom: 1rem;
}
.placeholder {
    opacity: 0.67;
}
wa-scroller {
    flex: 1;
    min-height: 0;
}
.row {
    align-items: center;
    display: flex;
    gap: 0.75rem;
    min-height: 2rem;
    padding: 0 0.25rem;
}
    .row .label {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
.actions {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.5rem;
}
</style>
