<template>
    <div data-component="biosignal-interface"
        :id="`epicurrents-biosignal-interface-${$store.state.APP.id}`"
        ref="interface"
    >
        <component v-if="$store.state.APP.uiComponentVisible.controls && !$store.state.INTERFACE.app.isExpanded"
            class="controls"
            :is="CONTROLS[$store.state.APP.activeModality || 'default']"
            :key="`biosignal-controls-${shownResourceKey}`"
            ref="controls"
            v-on:toggle-navigation="$emit('toggle-navigation')"
        >
        </component>
        <div class="content" :style="viewerStyles">
            <!-- Always split, so opening the side pane does not mount the viewers anew. -->
            <split-panel-view
                :primaryOpen="!!paneResource && !$store.state.APP.sidePaneMinimised"
                :primarySizeBounds="PANE_BOUNDS"
                primarySlot="end"
                :primaryStartSize="paneWidth"
                @resize="paneResized"
            >
                <template v-slot:start>
                    <component :is="SETTINGS.isMainComponent ? 'main' : 'div'"
                        class="viewer"
                        :key="`biosignal-viewer-${$store.state.APP.activeModality}`"
                        ref="viewer"
                        tabindex="-1"
                        @pointerdown.capture="reclaimFocus"
                    >
                        <!-- Scoped view -->
                        <template v-for="resource in visibleResources" :key="`viewer-${resource.id}`">
                            <resource-gate :resource="resource">
                                <component :is="VIEWERS[resource.modality]"
                                    :viewerSize="singleViewerSize"
                                />
                            </resource-gate>
                        </template>
                    </component>
                </template>
                <template v-slot:end>
                    <div v-if="paneResource" :class="paneClass">
                        <component :is="PANES[paneResource.modality]" :key="`pane-${paneResource.id}`"
                            :resource="paneResource"
                            :shown="isShown"
                        />
                    </div>
                </template>
            </split-panel-view>
        </div>
        <component v-if="$store.state.APP.uiComponentVisible.footer && !$store.state.INTERFACE.app.isExpanded"
            class="footer"
            :is="FOOTERS[$store.state.APP.activeModality || 'default']"
            :key="`biosignal-footer-${shownResourceKey}`"
            ref="footer"
        >
        </component>
    </div>
</template>

<script lang="ts">
import { computed, defineComponent, reactive, ref, Ref, ComponentPublicInstance, shallowReactive, shallowRef } from "vue"
import { T } from "#i18n"
import type { DataResource } from "@epicurrents/core/types"
import { useStore } from "vuex"

// Child components
import ControlsBar from '#app/controls/ControlsBar.vue'
import BiosignalFooter from './footers/BiosignalFooter.vue'
import ResourceGate from '#app/views/ResourceGate.vue'
import SplitPanelView from '#app/views/SplitPanelView.vue'
import { themeClass } from '#app/appContextClass'
import { shownResourceKey } from '#app/views/shownResourceKey'
import { SIDE_PANE_HOST, sidePaneChild, sidePaneTheme, type SidePaneHost, type Theme } from '#app/views/sidePane'
import { applicationViews, useContext } from "#root/src/config"
import { claimFocusOnPress } from "#root/src/util/press-focus"

/** Name of this view, as registered. */
const VIEW_NAME = 'biosignal'
/** Share of the view's width a side pane takes when it first opens. */
const PANE_OPENING_SHARE = 0.4

export default defineComponent({
    name: "BiosignalInterface",
    components: {
        BiosignalFooter,
        ControlsBar,
        ResourceGate,
        SplitPanelView,
    },
    props: {
        controlsComponent: {
            type: String,
            default: null,
        },
        footerComponent: {
            type: String,
            default: null,
        },
        navigatorComponent: {
            type: String,
            default: null,
        },
        selectorComponent: {
            type: String,
            default: null,
        },
    },
    setup () {
        //const store = useStore()
        const SETTINGS = useStore().state.SETTINGS.app
        // Expandable lists of the components by modality. Shallowly reactive, so a component added for a modality is
        // rendered without depending on something else to redraw the template, and the components are not proxied.
        const CONTROLS = shallowReactive<{ [name: string]: new () => ComponentPublicInstance<unknown> }>({
            default: ControlsBar,
        })
        const FOOTERS = shallowReactive<{ [name: string]: new () => ComponentPublicInstance<unknown> }>({
            default: BiosignalFooter,
        })
        const VIEWERS = shallowReactive<{ [name: string]: new () => ComponentPublicInstance<unknown> }>({})
        /**
         * Side pane components by modality, null for a modality whose module has none. A plain cache: it is filled
         * while the pane's resource is computed, and read only once that resource is there to redraw the template.
         */
        const PANES: { [name: string]: (new () => ComponentPublicInstance<unknown>) | null } = {}
        /** Width bounds of the side pane: room for a viewer page's controls, and the view kept in sight. */
        const PANE_BOUNDS = ['320px', '70%']
        const activeResources = reactive([] as DataResource[])
        /**
         * Children of the shown resource. Core replaces the list on the resource itself, past the reactive proxy, so
         * the change is heard through the resource's property event.
         */
        const children = shallowRef([] as DataResource[])
        /** Width of the side pane in pixels, kept while it is closed so it reopens as it was. */
        const paneWidth = ref(0)

        /** The resource whose children are listened to. */
        const parent = null as DataResource | null
        const rso = null as ResizeObserver | null
        const viewerHeight = ref(0)
        const viewerWidth = ref(0)
        // Unsubscribe from store mutations.
        const unsubscribe = null as null | (() => void)
        // DOM
        const controls = ref<typeof ControlsBar>() as Ref<typeof ControlsBar>
        const footer = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const viewer = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        return {
            CONTROLS,
            FOOTERS,
            PANES,
            PANE_BOUNDS,
            SETTINGS,
            VIEWERS,
            activeResources,
            children,
            paneWidth,
            parent,
            rso,
            viewerHeight,
            viewerWidth,
            unsubscribe,
            controls,
            footer,
            viewer,
        }
    },
    computed: {
        /** Whether this view is the one shown, so its side pane may hold what only one view at a time can. */
        isShown (): boolean {
            return this.$store.state.APP.view?.name === VIEW_NAME
        },
        /** Classes of the side pane: the theme it is shown in. */
        paneClass (): string[] {
            return ['pane', ...this.paneThemeClass]
        },
        /** The theme the side pane is shown in, null while it shows nothing. */
        paneTheme (): Theme | null {
            const child = this.paneResource
            const parent = this.shownResource
            if (!child || !parent) {
                return null
            }
            const view = this.$store.state.APP.view
            const childView = this.$store.state.INTERFACE.modules.get(child.modality)?.settings?.compatibleView
            const ownView = typeof childView === 'string' ? applicationViews.get(childView) : undefined
            const theme = sidePaneTheme(
                this.$store.state.INTERFACE.modules.get(parent.modality)?.settings?.sidePaneTheme as
                    'own' | 'view' | undefined,
                ownView ? (ownView.theme || ownView.defaultTheme) : null,
                view.theme || view.defaultTheme,
            )
            return theme
        },
        /** Classes of the theme the side pane is shown in, none while it shows nothing. */
        paneThemeClass (): string[] {
            return this.paneTheme ? themeClass(this.paneTheme) : []
        },
        /**
         * The child of the shown resource the side pane shows, or null when it shows none. None while another view is
         * shown, so a hidden pane holds no viewer page.
         */
        paneResource (): DataResource | null {
            if (!this.isShown) {
                return null
            }
            return sidePaneChild({ childResources: this.children }, this.$store.state.APP.sidePane, this.hasPane)
        },
        /** Key of the controls and the footer, which are mounted again when the shown child resource changes. */
        shownResourceKey (): string {
            return shownResourceKey(
                this.$store.state.APP.activeModality, this.$store.state.APP.activeDataset, this.visibleResources
            )
        },
        sidebarOpen (): boolean {
            // Check for open sidebars.
            return false
        },
        /**
         * The size of a single media container
         */
        singleViewerSize (): number[] {
            return [
                this.viewerWidth/(this.visibleResources.length || 1),
                this.viewerHeight
            ]
        },
        /**
         * Active resources, filtered to the current modality.
         *
         * `activeModality` updates synchronously with the active-resource change, while
         * `activeResources` is refreshed one tick later by `checkActiveResources`. The viewer
         * wrapper is keyed on `activeModality`; without this filter the key change remounts the
         * wrapper and the v-for renders the previous modality's viewer against the not-yet-updated
         * list. That viewer resolves its resource through `getActiveResource()` — already the new
         * resource — and writes its own modality's display defaults onto a resource of a different
         * modality. Filtering keeps the rendered viewers in step with the keyed modality.
         */
        visibleResources (): DataResource[] {
            const modality = this.$store.state.APP.activeModality
            return this.activeResources.filter(r => r.modality === modality)
        },
        /** The resource whose children the side pane shows: the first of the shown ones. */
        shownResource (): DataResource | null {
            return this.visibleResources[0] ?? null
        },
        viewerStyles (): string {
            let styles = ''
            if (!this.$store.state.APP.uiComponentVisible.controls) {
                styles += 'grid-row-start: top-margin;'
            }
            if (!this.$store.state.APP.uiComponentVisible.footer) {
                styles += 'grid-row-end: bottom-edge;'
            }
            return styles
        },
    },
    watch: {
        paneResource (value: DataResource | null, previous: DataResource | null) {
            if (value && !previous && !this.paneWidth) {
                this.paneWidth = Math.round((this.$el as HTMLElement).offsetWidth*PANE_OPENING_SHARE)
            }

        },
        shownResource: {
            handler (value: DataResource | null) {
                this.listenToChildren(value)
            },
            immediate: true,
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
         * Update active media resources.
         */
        checkActiveResources () {
            this.activeResources.length = 0
            const activeRes = this.$store.state.APP.activeDataset?.activeResources
            const modality = this.$store.state.APP.activeModality
            if (!activeRes || !modality) {
                return
            }
            // Confirm that this is the right interface for the modality before taking any of its components: the active
            // modality can name one shown in another view with none of its resources among the active ones, as when a
            // child resource is closed, and that module's components are not this view's to render.
            if (useContext(this.$store, modality).SETTINGS.compatibleView !== VIEW_NAME) {
                return
            }
            // There can be multiple resource windows open at the same time.
            const activeResources = activeRes.filter(r => r.modality === modality)
            // Select the appropriate control, footer and viewer components.
            if (!Object.hasOwn(this.CONTROLS, modality)) {
                this.CONTROLS[modality] = this.$store.getters.getResourceControls(modality)
            }
            if (!Object.hasOwn(this.FOOTERS, modality)) {
                this.FOOTERS[modality] = this.$store.getters.getResourceFooter(modality)
            }
            if (!Object.hasOwn(this.VIEWERS, modality)) {
                this.VIEWERS[modality] = this.$store.getters.getResourceViewer(modality)
            }
            this.activeResources.push(...activeResources)
        },
        /**
         * Whether the module of `modality` shows its resources in a side pane.
         * @param modality - The modality.
         */
        hasPane (modality: string) {
            if (!Object.hasOwn(this.PANES, modality)) {
                this.PANES[modality] = this.$store.getters.getResourcePane(modality)
            }
            return this.PANES[modality] !== null
        },
        /**
         * Follow the children of `resource`, the shown resource, in place of those of the one shown before.
         * @param resource - The shown resource, or null when none is.
         */
        listenToChildren (resource: DataResource | null) {
            if (this.parent !== resource) {
                this.parent?.removeAllEventListeners(this.$options.name!)
                this.parent = resource
                resource?.onPropertyChange('childResources', () => {
                    this.children = [...(resource.childResources ?? [])]
                }, this.$options.name!)
            }
            this.children = [...(resource?.childResources ?? [])]
        },
        /**
         * Keep the side pane's width as the user leaves it.
         * @param dimensions - Sizes of the two slots, the pane in `end`.
         */
        paneResized (dimensions: { start: number, end: number }) {
            if (this.paneResource && dimensions.end > 0) {
                this.paneWidth = dimensions.end
            }
        },
        /**
         * Take the keyboard back when the pointer is pressed over the viewers, whose hotkeys listen on this window. A
         * framed page, such as the side pane's, keeps every key event from the window while it has the focus, and a
         * control outside the viewers, such as a select, can stop them; a plot prevents the default action of a press,
         * which is what would otherwise move the focus out of either. The viewers' region takes the focus instead.
         * @param event - The press, in the capture phase.
         */
        reclaimFocus (event: PointerEvent) {
            const active = ((this.$el as HTMLElement).getRootNode() as Document | ShadowRoot).activeElement
            if (active instanceof HTMLIFrameElement) {
                active.blur()
                window.focus()
            }
            if (this.viewer) {
                claimFocusOnPress(event, this.viewer)
            }
        },
        //footerUpdate (update: [any, any]) {
            //this.footer?.update(update)
        //},
        viewerResized (elements?: ResizeObserverEntry[]) {
            // Check that the element still exists (this method may also fired when the component is destroyed).
            if (!elements?.length) {
                this.viewerWidth = this.viewer?.offsetWidth || 0
                this.viewerHeight = this.viewer?.offsetHeight || 0
            } else {
                this.viewerWidth = elements[0].borderBoxSize[0].inlineSize
                this.viewerHeight = elements[0].borderBoxSize[0].blockSize
            }
        },
    },
    provide () {
        const host: SidePaneHost = {
            theme: computed(() => this.paneTheme),
        }
        return { [SIDE_PANE_HOST as symbol]: host }
    },
    beforeMount () {
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        this.unsubscribe = this.$store.subscribe(async (mutation) => {
            if (mutation.type === 'set-active-resource' || mutation.type === 'set-active-dataset') {
                // Update active resources list and resize observer when the active resource changes.
                if (!mutation.payload) {
                    // Disconnect the observer from the old viewer element.
                    this.rso?.disconnect()
                    this.rso = null
                    this.checkActiveResources()
                } else {
                    this.$nextTick(() => {
                        if (this.viewer) {
                            this.checkActiveResources()
                            this.viewerResized()
                            // Reconnect the observer.
                            this.rso = new ResizeObserver(this.viewerResized)
                            this.rso.observe(this.viewer)
                        }
                    })
                }
            }
        })
        // Set up resize observer for the media container.
        this.rso = new ResizeObserver(this.viewerResized)
        this.rso.observe(this.viewer)
        this.$store.dispatch('display-viewer')
        this.checkActiveResources()
    },
    beforeUnmount () {
        if (this.unsubscribe) {
            this.unsubscribe()
        }
        this.rso?.disconnect()
        this.parent?.removeAllEventListeners(this.$options.name!)
    },
})
</script>

<style scoped>
[data-component="biosignal-interface"] {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    background-color: var(--epicv-background);
}
.controls {
    position: relative;
    flex-basis: calc(2.25rem + 1px);
    max-height: calc(2.25rem + 1px);
}
.content {
    position: relative;
    flex: 1;
    min-height: 0;
}
.viewer {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
}
    /* Focused by a press, so the hotkeys reach the window; not a stop in the tab order, and given no outline. */
    .viewer:focus {
        outline: none;
    }
.pane {
    width: 100%;
    height: 100%;
    border-left: 1px solid var(--epicv-border);
}
.footer {
    position: relative;
    flex-basis: calc(1.5rem + 1px);
}
</style>
