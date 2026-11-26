<template>
    <AppFooter>
        <div class="breadcrumbs">
            <wa-breadcrumb>
                <wa-breadcrumb-item v-if="RESOURCE"
                    :class="{ 'no-link': activeChild === null }"
                    @click="deactivateChild"
                >
                    {{ RESOURCE.name }}
                </wa-breadcrumb-item>
                <wa-breadcrumb-item v-if="RESOURCE && activeChild" class="no-link">
                    {{ activeChild.name }}
                </wa-breadcrumb-item>
            </wa-breadcrumb>
        </div>
        <slot></slot>
        <div v-if="paneModalities.length" class="panes">
            <template v-for="modality of paneModalities" :key="`pane-toggle-${modality}`">
                <button
                    :aria-pressed="$store.state.APP.sidePane === modality"
                    class="pane-toggle"
                    :title="$t('Show {name} beside the recording', { name: moduleName(modality) })"
                    type="button"
                    @click="togglePane(modality)"
                >
                    {{ moduleName(modality) }}
                </button>
                <button v-if="$store.state.APP.sidePane === modality && $store.state.APP.sidePaneMinimised"
                    :aria-label="$t('Return {name} into the pane', { name: moduleName(modality) })"
                    class="pane-toggle pane-restore"
                    :title="$t('Return {name} into the pane', { name: moduleName(modality) })"
                    type="button"
                    @click="restorePane"
                >
                    <app-icon name="pip_exit"></app-icon>
                </button>
            </template>
        </div>
    </AppFooter>
</template>

<script lang="ts">
import { defineComponent, shallowRef } from "vue"
import { useStore } from "vuex"
import AppFooter from "./AppFooter.vue"
import { T } from "#i18n"
import type { DataResource } from "@epicurrents/core/types"
import { sidePaneModalities } from "#app/views/sidePane"

export default defineComponent({
    name: 'DefaultFooter',
    components: {
        AppFooter, // This is loaded synchronously
    },
    setup () {
        const ID = 'DefaultFooter-' + useStore().state.APP.runningId++
        const RESOURCE = shallowRef(null as null | DataResource)
        // The open child is kept here and not read off the resource in the template: core sets it on the resource
        // itself, past the reactive proxy, so the change is heard through the resource's property event.
        const activeChild = shallowRef(null as null | DataResource)
        /** Children of the resource, heard through its property event for the same reason. */
        const children = shallowRef([] as DataResource[])
        const unsubscribe = null as null | (() => void)
        return {
            ID,
            RESOURCE,
            activeChild,
            children,
            unsubscribe,
        }
    },
    computed: {
        /**
         * Modalities of the resource's children that can be shown in a side pane beside it, offered while the view
         * hosts one.
         */
        paneModalities (): string[] {
            if (!this.$store.state.APP.view?.sidePane) {
                return []
            }
            return sidePaneModalities(
                { childResources: this.children },
                modality => this.$store.getters.getResourcePane(modality) !== null,
            )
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
        checkActiveResource () {
            const active = this.$store.state.APP.activeDataset?.resources.find(
                r => r.resource.isActive
            )?.resource || null
            if (active?.id !== this.RESOURCE?.id) {
                this.RESOURCE?.unsubscribeAll(this.ID)
                this.RESOURCE = active
                active?.onPropertyChange('activeChildResource', this.readActiveChild, this.ID)
                active?.onPropertyChange('childResources', this.readChildren, this.ID)
            }
            this.readActiveChild()
            this.readChildren()
        },
        deactivateChild () {
            if (this.RESOURCE && this.activeChild) {
                this.$store.dispatch('set-active-child-resource', { child: null, parent: this.RESOURCE })
            }
        },
        /**
         * The short name of the module of `modality`, which names the pane it shows.
         * @param modality - The modality.
         */
        moduleName (modality: string) {
            return this.$t(this.$store.state.MODULES.get(modality)?.moduleName.short || modality)
        },
        readActiveChild () {
            this.activeChild = this.RESOURCE?.activeChildResource || null
        },
        readChildren () {
            this.children = [...(this.RESOURCE?.childResources ?? [])]
        },
        /** Restore the minimised side pane, which takes its content back from wherever it was shown. */
        restorePane () {
            this.$store.dispatch('set-side-pane-minimised', false)
        },
        /**
         * Show the children of `modality` in the side pane, or close the pane when it shows them already.
         * @param modality - The modality.
         */
        togglePane (modality: string) {
            this.$store.dispatch('set-side-pane', this.$store.state.APP.sidePane === modality ? null : modality)
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch('add-component-styles', { component: this.$options.name, styles: this.$options.__scopeId })
        this.checkActiveResource()
    },
    mounted () {
        this.unsubscribe = this.$store.subscribe((mutation: any) => {
            if (mutation.type === 'set-active-resource') {
                this.$nextTick(() => {
                    this.checkActiveResource()
                })
            }
        })
    },
    beforeUnmount () {
        this.unsubscribe?.()
        this.RESOURCE?.unsubscribeAll(this.ID)
    },
})
</script>

<style scoped>
.breadcrumbs {
    padding: 0 0.5rem;
}
    .breadcrumbs wa-breadcrumb-item::part(label) {
        font-size: 0.8rem;
        height: 1.5rem;
        line-height: 1.5rem;
    }
    .breadcrumbs wa-breadcrumb-item.no-link::part(label) {
        cursor: default;
    }
.panes {
    display: flex;
    margin-left: auto;
    padding: 0 0.25rem;
}
    .pane-toggle {
        height: 1.5rem;
        padding: 0 0.5rem;
        border: none;
        background: none;
        color: var(--epicv-text-minor);
        font: inherit;
        cursor: pointer;
    }
    .pane-toggle:hover {
        color: var(--epicv-text-main);
    }
    .pane-restore {
        display: flex;
        align-items: center;
        padding: 0 0.25rem;
    }
    .pane-toggle[aria-pressed="true"] {
        color: var(--epicv-text-main);
        background-color: var(--epicv-background-active);
    }
</style>
