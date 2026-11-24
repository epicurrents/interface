<template>
    <split-panel-view
        data-component="eeg-viewer"
        orientation="vertical"
        :primary-size-bounds="['75px', '20%']"
        primary-slot="end"
        :primary-start-size="navigatorHeight"
        @resize="handleNavigatorResize"
    >
        <template v-slot:start>
            <split-panel-view
                data-component="eeg-data"
                :primary-open="sidebarOpen !== null"
                :primary-size-bounds="['300px', '40%']"
                primary-slot="end"
                :primary-start-size="sidebarWidth"
                @resize="handleSidebarResize"
            >
                <template v-slot:start>
                    <div data-component="emg-viewer"
                        ref="component"
                        @pointerleave="handlePointerLeave($event)"
                    >
                        <div ref="wrapper" class="main">
                            <division-grid
                                :horizontalDivs="nHorizontalDivs"
                                :verticalDivs="nVerticalDivs"
                                :viewerSize="plotDimensions"
                            />
                            <emg-plot ref="plot" v-if="overlay"
                                class="plot"
                                :dimensions="plotDimensions"
                                :horizontalDivs="nHorizontalDivs"
                                :overlay="overlay"
                                :verticalDivs="nVerticalDivs"
                                :secPerPage="secPerPage"
                                :visibleRange="visibleRange"
                                v-on:double-click="handleDoubleClick"
                                v-on:go-backward="goBackward"
                                v-on:go-forward="goForward"
                                v-on:go-to="goTo"
                                v-on:loaded="resizeElements"
                                v-on:mouse-click="handlePlotMouseClick"
                                v-on:pointer-down="handlePlotPointerdown"
                                v-on:pointer-drag="handlePlotPointerDrag"
                                v-on:pointer-drag-cancel="handlePlotPointerDragCancel"
                                v-on:pointer-drag-end="handlePlotPointerDragEnd"
                                v-on:pointer-up="handlePlotPointerup"
                                v-on:plot-navigation="handlePlotNavigation"
                                v-on:plot-updated="handlePlotUpdated"
                                v-on:touch-start="handlePlotTouchStart"
                            />
                            <!-- Annotations: a cascade draws them per row, read-only. -->
                            <cascade-annotations v-if="cascadeMontage"
                                :montage="cascadeMontage"
                                :plotDimensions="plotDimensions"
                                :pxPerSecond="pxPerSecond"
                            />
                            <annotation-labels v-if="!cascadeMontage && overlay"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :secPerPage="secPerPage"
                                :SETTINGS="SETTINGS"
                                :viewRange="secPerPage"
                                v-on:delete-annotation="removeUserEvents"
                                v-on:edit-annotation="editEvent"
                                v-on:updated="handleEventsUpdated"
                            />
                            <!-- Selected signal segments: a cascade draws one bar per row a selection crosses. -->
                            <template v-if="!cascadeMontage">
                                <div v-for="(_selection, idx) in plotSelections" :key="`drag-selection-${idx}`"
                                    :id="`signal-selection-${idx}`"
                                    class="selection-area"
                                    :style="selectionStyles"
                                    @click="handleSelectionClick(idx)"
                                    @contextmenu.prevent=""
                                ></div>
                            </template>
                            <cascade-selections v-if="cascadeMontage"
                                :activeSelectionIdx="cascadeActiveSelectionIdx"
                                :montage="cascadeMontage"
                                :plotDimensions="plotDimensions"
                                :plotSelections="plotSelections"
                                :pxPerSecond="pxPerSecond"
                                v-on:selection-click="handleSelectionClick"
                            />
                            <div v-if="selectionBound"
                                class="selection-bound"
                                :style="selectionBoundStyles"
                            ></div>
                            <!-- Cursors must come after the plot element to be placed on top of it -->
                            <vertical-cursors ref="cursors"
                                :cascade="cascadeMontage"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :viewRange="secPerPage"
                                v-on:main-cursor-position=""
                            ></vertical-cursors>
                            <viewer-overlay ref="overlay"
                            ></viewer-overlay>
                        </div>
                    </div>
                </template>
                <template v-slot:end>
                    <annotation-sidebar ref="sidebar"
                        :areDeletedEvents="undoableRemoveEvents.length > 0"
                        class="sidebar"
                        :open="sidebarOpen === 'annotations'"
                        :selections="plotSelections"
                        :tab="sidebarTab"
                        :viewStep="secPerPage"
                        :visibleRange="visibleRange"
                        :width="sidebarWidth"
                        v-on:close="hideSideDrawer"
                        v-on:create-events="createEvents"
                        v-on:remove-event="removeUserEvents"
                        v-on:tab-changed="selectDrawerTab"
                        v-on:undo-remove="undoRemoveEvents"
                    ></annotation-sidebar>
                </template>
            </split-panel-view>
        </template>
        <template v-slot:end>
            <emg-navigator ref="navigator"
                class="navigator"
                :cursorPos="cursors?.mainCursorPos || 0"
                :height="navigatorHeight"
                :selectionBound="selectionBound"
                :visibleRange="navigatorRange"
                :width="viewerSize[0]"
                v-on:loaded="resizeElements"
                v-on:backward="goBackward"
                v-on:forward="goForward"
                v-on:navigation="handlePlotNavigation"
            />
        </template>
    </split-panel-view>
</template>

<script lang="ts">
import { defineComponent, PropType, reactive, Ref, ref, toRef } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import type {
    ContextMenuContext,
    SignalSelectionLimit,
} from "#types/interface"
import { useEmgContext } from '..'
import { useBiosignalAnalysis } from '#app/views/biosignal/useBiosignalAnalysis'
import { useBiosignalAnnotations } from '#app/views/biosignal/useBiosignalAnnotations'
import { useBiosignalAnnotationEditor } from '#app/views/biosignal/useBiosignalAnnotationEditor'
import { useBiosignalKeyboard } from '#app/views/biosignal/useBiosignalKeyboard'
import { useBiosignalLayout } from '#app/views/biosignal/useBiosignalLayout'
import { useBiosignalNavigation } from '#app/views/biosignal/useBiosignalNavigation'
import { useBiosignalPointer } from '#app/views/biosignal/useBiosignalPointer'
import { EmgEvent, EmgRecording } from '@epicurrents/emg-module'
import { Log } from 'scoped-event-log'

import AnnotationSidebar from '#app/views/biosignal/sidebars/AnnotationSidebar.vue'
import AnnotationLabels from '#app/views/biosignal/overlays/AnnotationLabels.vue'
import CascadeAnnotations from '#app/views/biosignal/overlays/CascadeAnnotations.vue'
import CascadeSelections from '#app/views/biosignal/overlays/CascadeSelections.vue'
import AnnotationEditor from '#app/views/biosignal/overlays/AnnotationEditor.vue'
import ChannelHighlights from '#app/views/biosignal/overlays/ChannelHighlights.vue'
import DivisionGrid from '#app/views/biosignal/overlays/DivisionGrid.vue'
import EmgNavigator from './EmgNavigator.vue'
import EmgPlot from './EmgPlot.vue'
import SplitPanelView from '#app/views/SplitPanelView.vue'
import VerticalCursors from '#app/views/biosignal/overlays/VerticalCursors.vue'
import ViewerOverlay, { type PointerEventOverlay } from '#app/overlays/PointerEventOverlay.vue'
import { groupSelectionsBySpan } from '#app/views/biosignal/eventChannels'
import { stackStart } from '../sweep'
import type { PlotSelection } from '#app/views/biosignal/types'
import type {
    AnnotationEventTemplate,
    BiosignalAnnotationEvent,
    BiosignalCascadeMontage,
} from "@epicurrents/core/types"
import { type DragAction } from '#app/views/biosignal/useBiosignalPointer'


export default defineComponent({
    name: 'EmgViewer',
    props: {
        viewerSize: {
            type: Array as PropType<number[]>,
            required: true,
        },
    },
    components: {
        AnnotationLabels,
        AnnotationEditor,
        AnnotationSidebar,
        CascadeAnnotations,
        CascadeSelections,
        ChannelHighlights,
        DivisionGrid,
        EmgNavigator,
        EmgPlot,
        SplitPanelView,
        VerticalCursors,
        ViewerOverlay,
    },
    setup (props) {
        const store = useStore()
        const context = useEmgContext(store, 'EmgViewer')
        const viewerSize = toRef(props, 'viewerSize') as Ref<number[]>
        const annotations = useBiosignalAnnotations(context.RESOURCE)
        const activeCursorTool = ref(null as string | null)
        const activeMontageVersion = ref(0)
        const activeSelection = ref(null as PlotSelection | null)
        const contextMenu = ref(null as ContextMenuContext | null)
        const dataSetupDone = ref(false)
        const dragAction = ref<DragAction | null>(null)
        const editingEvents = ref([] as BiosignalAnnotationEvent[])
        const editingEventsMode = ref('new' as 'new' | 'edit')
        const navigatorHeight = ref(75)
        const plotSelections = reactive([] as PlotSelection[])
        const resolvePlotUpdate = ref(null as ((result: any) => void) | null)
        const secPerPage = ref(0)
        const selectedIndex = ref(0)
        const selectionBound = ref(null as SignalSelectionLimit | null)
        const sidebarOpen = ref(null as string | null)
        const sidebarTab = ref('events') // Default to events tab.
        const sidebarWidth = ref(350)
        // Template refs
        const component = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const cursors = ref<InstanceType<typeof VerticalCursors>>() as Ref<InstanceType<typeof VerticalCursors>>
        const sidebar = ref<HTMLVideoElement>() as Ref<HTMLVideoElement>
        const navigator = ref<InstanceType<typeof EmgNavigator>>() as Ref<InstanceType<typeof EmgNavigator>>
        const overlay = ref<PointerEventOverlay>() as Ref<PointerEventOverlay>
        const plot = ref<InstanceType<typeof EmgPlot>>() as Ref<InstanceType<typeof EmgPlot>>
        const wrapper = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        // Pointer interaction handlers
        const pointerLeaveHandlers = [] as ((event?: PointerEvent) => void)[]
        // Unsubscribe from store mutations
        const unsubscribe = null as (() => void) | null
        const unsubscribeActions = null as (() => void) | null

        // ── Composable setup ─────────────────────────────────────────────────
        const layout = useBiosignalLayout(
            context.SETTINGS,
            viewerSize,
            secPerPage,
            sidebarOpen,
            sidebarWidth,
            { plot, navigator },
            cursors as Ref<{ updateCursors(): void } | undefined>,
            ref(0),
            navigatorHeight,
        )
        const { borderWidth, pxPerSecond, visibleRange } = layout
        const annoEditor = useBiosignalAnnotationEditor(context.RESOURCE, editingEvents, editingEventsMode)

        const analysis = useBiosignalAnalysis(context.RESOURCE, plotSelections, 'EmgViewer')

        const nav = useBiosignalNavigation(
            context.RESOURCE,
            context.SETTINGS,
            visibleRange,
            (position, goTo) => {
                // A page, or in a cascade the whole stack, so the target lands where page turns would put it.
                goTo(stackStart(position, context.RESOURCE.activeMontage?.pageStep || secPerPage.value))
            }
        )

        const pointer = useBiosignalPointer({
            resource: context.RESOURCE,
            settings: context.SETTINGS,
            activeCursorTool,
            activeSelection,
            borderWidth,
            contextMenu,
            cursors: cursors as Ref<{
                disable: () => void, enable: () => void, setCursorPos: (n: number) => void, updateCursors: () => void
            }>,
            dragAction,
            overlay,
            plotSelections,
            pointerLeaveHandlers,
            pxPerSecond,
            resolvePlotUpdate,
            selectedIndex,
            selectionBound,
            visibleRange,
            wrapper,
            onCloseAnalysis: analysis.closeAnalysisWindow,
            onExitEditor: annoEditor.exitEventEditor,
            onOpenAnalysis: () => analysis.openAnalysisWindow(),
        })

        const keyboard = useBiosignalKeyboard(
            ['annotation', 'examine', 'inspect', 'notch'],
            context.SETTINGS,
            () => [],
            () => (store.state as any).INTERFACE.app.hotkeyAltOrOpt,
            () => {
                store.dispatch('emg.set-cursor-tool', null)
                analysis.closeAnalysisWindow()
                contextMenu.value = null
                pointer.hideAllDragElements()
                store.dispatch('emg.set-open-sidebar', null)
                annoEditor.exitEventEditor()
                pointer.removeAllDragElements(true)
                if (activeSelection.value) {
                    activeSelection.value.canceled = true
                }
                dragAction.value = null
                selectionBound.value = null
            }
        )

        return {
            activeCursorTool,
            /** Bumped on a montage switch, so the computeds that read the plain montage getter re-evaluate. */
            activeMontageVersion,
            activeSelection,
            contextMenu,
            dataSetupDone,
            dragAction,
            editingEvents,
            editingEventsMode,
            navigatorHeight,
            plotSelections,
            secPerPage,
            selectedIndex,
            selectionBound,
            sidebarOpen,
            sidebarTab,
            sidebarWidth,
            // Template refs
            component,
            cursors,
            sidebar,
            navigator,
            overlay,
            plot,
            wrapper,
            // Handlers
            pointerLeaveHandlers,
            // Unsubscribers
            unsubscribe,
            unsubscribeActions,
            resolvePlotUpdate,
            // Context properties.
            ...context,
            // Composables
            ...annotations,
            ...layout,
            ...keyboard,
            hotkeyEvents: keyboard.hotkeyEvents,
            ...annoEditor,
            ...analysis,
            ...nav,
            analysisWindow: analysis.analysisWindow,
            ...pointer,
        }
    },
    watch: {
        secPerPage () {
            this.syncCascadePageLength()
        },
        viewerSize (value) {
            if (!value || !value[0] || !value[1]) {
                return
            }
            this.resizeElements()
            this.$nextTick(() => {
                this.calculatePxPerSecond()
            })
        },
    },
    computed: {
        cascadeActiveSelectionIdx (): number {
            return this.activeSelection ? this.plotSelections.indexOf(this.activeSelection) : -1
        },
        /** The active montage when it is a cascade, otherwise null. */
        cascadeMontage (): BiosignalCascadeMontage | null {
            void this.activeMontageVersion
            const active = this.RESOURCE.activeMontage
            return active?.isCascade ? active as BiosignalCascadeMontage : null
        },
        /** Seconds on screen, which in a cascade is the whole stack. */
        navigatorRange (): number {
            void this.activeMontageVersion
            const step = this.cascadeMontage?.pageStep
            return step ? step : this.visibleRange
        },
        nHorizontalDivs (): number {
            return this.SETTINGS.viewport.mainAxis === 'y' && this.SETTINGS.viewport.verticalDivs
            ? this.SETTINGS.viewport.verticalDivs*this.viewerSize[0]/this.viewerSize[1]
            : this.SETTINGS.viewport.horizontalDivs
        },
        nVerticalDivs (): number {
            return this.SETTINGS.viewport.mainAxis === 'x' && this.SETTINGS.viewport.horizontalDivs
            ? this.SETTINGS.viewport.horizontalDivs*this.viewerSize[1]/this.viewerSize[0]
            : this.SETTINGS.viewport.verticalDivs
        },
    },
    methods: {
        activeMontageChanged () {
            this.hideAllOverlayElements()
            this.activeMontageVersion++
            const cascade = this.cascadeMontage
            if (cascade) {
                this.syncCascadePageLength()
                // Stacks sit on a grid of whole stacks, where playback and page turns put them.
                const aligned = stackStart(this.RESOURCE.viewStart, cascade.pageStep || 0)
                if (Math.abs(aligned - this.RESOURCE.viewStart) > 1e-9) {
                    this.goTo(aligned)
                }
            }
        },
        /** Follow a changed row count on the cascade the recording already has. */
        cascadeRowCountChanged () {
            const cascade = this.RESOURCE.montages.find(m => m.isCascade) as BiosignalCascadeMontage | undefined
            if (cascade) {
                (cascade as { rowCount: number }).rowCount = this.SETTINGS.cascade.rowCount
                this.activeMontageVersion++
                // The rows are rebuilt in place, so the cursor overlay sees no new cascade to follow.
                this.cursors?.updateCursors()
            }
        },
        /** Follow the module's active cursor tool, restyling the plot surfaces to match. */
        cursorToolChanged () {
            const tool = this.getFieldValue(`${this.SCOPE}.cursor-tool`) as string | null
            const cursor = tool === 'inspect' ? 'zoom-in' : 'initial'
            this.overlay.style.cursor = cursor
            this.plot.$el.style.cursor = cursor
            this.activeCursorTool = tool
        },
        /** Follow which sidebar the module reports as open. */
        openSidebarChanged () {
            this.sidebarOpen = this.getFieldValue(`${this.SCOPE}.open-sidebar`) as string | null
        },
        /**
         * Override the default I18n translate method.
         * Returns a component-specific translation (default) or a
         * general translation (fallback) for the given key string.
         */
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        Log (event: any) {
            console.log(event)
        },
        /**
         * Add a `handler` method for when the pointer leaves the given `element`.
         * @param handler - method to execute in the event of pointer leaving the element
         */
        /**
         * Return a promise that resolves when the plot is updated next time.
         */
        awaitPlotUpdate (): Promise<any> {
            return new Promise<any>((resolve) => {
                this.resolvePlotUpdate = resolve
            })
        },
        clearCursorTool () {
            this.$store.dispatch('emg.set-cursor-tool', null)
        },
        createEvents (props?: {
            channels?: string[],
            codes?: Record<string, number | string>,
            duration?: number,
            skipEditor?: boolean,
            start?: number,
            text?: string,
        }) {
            const eventClass = !props || props.codes === undefined
                               ? this.SETTINGS.annotations.classes.default
                               : Object.entries(this.SETTINGS.annotations.classes)
                                       .filter(
                                        ([k, t]) => k === 'event-code' &&
                                                    Object.keys(t.codes)
                                                          .every((c) => Object.keys(props.codes || {}).includes(c))
                                       )[0][1]
            const undoEvents = [] as BiosignalAnnotationEvent[]
            if (this.plotSelections.length) {
                // Selections on several channels over the same span are one event on all of them.
                for (const group of groupSelectionsBySpan(this.plotSelections)) {
                    const channels = [...new Set(group.selections.flatMap(
                        sel => sel.channel ? [sel.channel.name] : []
                    ))]
                    const names = group.selections.map(sel => sel.channel ? sel.channel.name : 'global')
                    const newEvent = EmgEvent.fromTemplate({
                        annotator: '',
                        background: false,
                        channels,
                        class: eventClass.name,
                        codes: eventClass.codes || [],
                        duration: group.range[1] - group.range[0],
                        id: `annotation_${Date.now()}_${names.join('_')}`,
                        label: props?.text || '',
                        priority: 1,
                        start: group.range[0],
                        text: '',
                        value: null,
                    } as AnnotationEventTemplate)
                    this.addUserEvents(newEvent)
                    undoEvents.push(newEvent)
                    if (!props?.skipEditor) {
                        this.editingEvents.push(newEvent)
                    }
                }
                this.plotSelections.splice(0)
            } else if (props?.channels?.length) {
                for (const chan of props.channels) {
                    const newEvent = EmgEvent.fromTemplate({
                        annotator: 'Unknown',
                        background: false,
                        channels: this.RESOURCE.visibleChannels.filter(
                                     c => c.name === chan
                                   ).map(c => c.name),
                        class: eventClass.name,
                        codes: eventClass.codes || [],
                        duration: props?.duration ? props.duration : 0,
                        id: `annotation_${Date.now()}_${chan}`,
                        label: props?.text || '',
                        priority: 1,
                        start: props?.start || 0,
                        text: '',
                        value: null,
                    } as AnnotationEventTemplate)
                    this.addUserEvents(newEvent)
                    undoEvents.push(newEvent)
                    if (!props?.skipEditor) {
                        this.editingEvents.push(newEvent)
                    }
                }
            } else {
                const newEvent = EmgEvent.fromTemplate({
                    annotator: 'Unknown',
                    background: false,
                    channels: [],
                    class: eventClass.name,
                    codes: eventClass.codes || [],
                    duration: props?.duration ? props.duration : 0,
                    id: `annotation_${Date.now()}`,
                    label: props?.text || '',
                    priority: 1,
                    start: props?.start || 0,
                    text: '',
                    value: null,
                } as AnnotationEventTemplate)
                this.RESOURCE.addEvents(newEvent)
                undoEvents.push(newEvent)
                if (!props?.skipEditor) {
                    this.editingEvents.push(newEvent)
                }
            }
            if (!props?.skipEditor) {
                this.editingEventsMode = 'new'
            }
            this.addUndoAction('add-annotations', true, ...undoEvents)
        },
        /**
         * Get the channel name for the active source channel.
         * @returns Name of the channel or null if the channel name cannot be found.
         */
        getSourceChannelName (channel: { name?: string | null }) {
            return channel.name || null
        },
        /**
         * Move the view backward `step` amount of seconds from the current location.
         * @param step - Amount of seconds (optional, defaults to page length setting).
         */
        handleContextMenuAction (props: any) {
            switch (props.action) {
                case ('cancel-selection'): {
                    this.selectionBound = null
                    break
                }
                case ('create-events'): {
                    this.createEvents(props)
                    break
                }
                case ('end-channel-selection'): {
                    if (!this.selectionBound?.channel || !this.contextMenu) {
                        break
                    }
                    this.createSignalSelection(
                        this.selectionBound.position,
                        this.contextMenu.timestamp,
                        this.selectionBound.channelProps
                    )
                    this.selectionBound = null
                    break
                }
                case ('end-global-selection'): {
                    if (!this.selectionBound || !this.contextMenu) {
                        break
                    }
                    this.createSignalSelection(this.selectionBound.position, this.contextMenu.timestamp, null)
                    this.selectionBound = null
                    break
                }
                case ('start-channel-selection'): {
                    if (this.contextMenu?.channel) {
                        const relY = (
                            this.contextMenu.position[1] + this.borderWidth.bottom
                        )/this.overlay.getOffsetHeight()
                        this.selectionBound = {
                            channel: this.contextMenu.channel,
                            channelProps: this.RESOURCE.getChannelAtYPosition(relY),
                            position: this.contextMenu.timestamp,
                        }
                    }
                    break
                }
                case ('start-global-selection'): {
                    if (this.contextMenu) {
                        this.selectionBound = {
                            channel: null,
                            channelProps: null,
                            position: this.contextMenu.timestamp,
                        }
                    }
                    break
                }
            }
            this.contextMenu = null
        },
        /**
         * Handle keyup events with the viewer visible.
         */
        /**
         * Handle keyup events with the viewer visible.
         */
        async handleKeyup (event: KeyboardEvent) {
            if (event.target && (event.target as HTMLElement).tagName.match(/input|textarea/i)) {
                // Don't handle hotkeys if the user is typing in an input or textarea element.
                return
            }
            if (event.key === 'Escape') {
                // These are handled on key down.
            } else if (event.code === 'Space') {
                // Toggle play/pause on space key.
                this.RESOURCE.isAudioPlaying ? this.RESOURCE.pauseAudio() : this.RESOURCE.playAudio()
            } else {
                const quickCode = event.code.match(/Digit(\d)/)
                if (quickCode) {
                    // Execute a quick code action depending on the active hotkey.
                    if (this.hotkeyEvents.annotation && this.plotSelections.length) {
                        if (this.RESOURCE.annotationsLocked) {
                            Log.warn(
                                [
                                    'Annotations are locked.',
                                    'No events or labels can be added to the recording.'
                                ],
                                this.$options.name!,
                                { announce: this.RESOURCE.annotationsHold ?? false }
                            )
                            this.hotkeyEvents.annotation = false
                            return
                        }
                        for (const props of Object.values(this.SETTINGS.annotations.classes)) {
                            const code = parseInt(quickCode[1])
                            if (props.quickCode === code) {
                                this.createEvents(props)
                                this.hotkeyEvents.annotation = false
                                return
                            }
                        }
                    }
                } else if (this.hotkeyEvents.annotation && event.code === this.SETTINGS.hotkeys.annotation.code) {
                    this.toggleSidebar('annotations')
                    this.hotkeyEvents.annotation = false
                } else if (this.hotkeyEvents.examine && event.code === this.SETTINGS.hotkeys.examine.code) {
                    this.analysisWindow.nr++
                    this.analysisWindow.tab = 'examine'
                    if (!this.analysisWindow.open) {
                        await this.openAnalysisWindow()
                    }
                    this.hotkeyEvents.examine = false
                } else if (this.hotkeyEvents.inspect && event.code === this.SETTINGS.hotkeys.inspect.code) {
                    this.toggleCursorTool('inspect')
                    this.hotkeyEvents.inspect = false
                } else if (
                    this.hotkeyEvents.notch && event.code === this.SETTINGS.hotkeys.notch.code &&
                    this.SETTINGS.notchDefaultFrequency
                ) {
                    if (this.RESOURCE.filters.notch) {
                        // If notch filter is active, disable.
                        this.$store.dispatch('emg.set-notch-filter', 0)
                    } else {
                        // Enable notch filter with default frequency.
                        this.$store.dispatch('emg.set-notch-filter', this.SETTINGS.notchDefaultFrequency)
                    }
                    this.hotkeyEvents.notch = false
                }
            }
        },
        /**
         * Hide all elements overlaying the plot, including windows.
         */
        hideAllOverlayElements () {
            this.analysisWindow.open = false
            this.contextMenu = null
            this.hideAllDragElements()
        },
        /**
         * Double-click: in a cascade, leave it for the page holding the clicked time; otherwise the shared handling.
         */
        handleDoubleClick (event: CustomEvent) {
            if (!this.cascadeMontage) {
                this.handlePlotDoubleClick(event)
                return
            }
            const position = Math.max(0, event.detail.startPos as number)
            this.setCascade(false)
            this.$nextTick(() => {
                this.goTo(stackStart(position, this.secPerPage))
            })
        },
        hideSideDrawer () {
            this.$store.dispatch('emg.set-open-sidebar', null)
        },
        removeAllOverlayElements (keepActiveDrag = false) {
            this.analysisWindow.open = false
            this.contextMenu = null
            this.removeAllDragElements(keepActiveDrag)
        },
        selectDrawerTab (value: string) {
            this.sidebarTab = value
        },
        /**
         * Show the cascade of the first channel, building it on first use, or return to the raw signals. A cascade
         * needs the signal buffer, so it is refused until the cache has data.
         */
        async setCascade (on: boolean) {
            if (!on) {
                this.$store.dispatch('emg.set-active-montage', null)
                return
            }
            if (!this.dataSetupDone || !this.RESOURCE.channels.length) {
                return
            }
            const names = await this.RESOURCE.addCascadeMontages(this.SETTINGS.cascade.rowCount, this.secPerPage)
            const name = `cascade:${this.RESOURCE.channels[0].name}`
            if (!names.includes(name)) {
                Log.error(`The cascade of '${this.RESOURCE.channels[0].label}' could not be built.`, this.$options.name!)
                return
            }
            this.cascadeRowCountChanged()
            this.$store.dispatch('emg.set-active-montage', name)
        },
        signalCacheChanged () {
            if (this.RESOURCE.signalCacheStatus[1] > 0) {
                this.dataSetupDone = true
            }
        },
        /** A cascade row is one page, so its length follows the page the viewer draws. */
        syncCascadePageLength () {
            const cascade = this.RESOURCE.activeMontage
            if (cascade?.isCascade && this.secPerPage > 0 && cascade.pageLength !== this.secPerPage) {
                cascade.pageLength = this.secPerPage
                this.activeMontageVersion++
            }
        },
        timebaseChanged () {
            this.secPerPage = this.SETTINGS.epochMode.epochLength ||
                              this.nHorizontalDivs*this.RESOURCE.timebase/1000
            this.calculatePxPerSecond()
        },
        toggleChannelActive (channel: { id?: string | null, isActive: boolean }) {
            if (!channel?.id) {
                return // Raw signals.
            }
            channel.isActive = !channel.isActive
        },
        toggleChannelMenu (channel: { id?: string | null }) {
            if (!channel?.id) {
                return // Raw signals.
            }
        },
        toggleCursorTool (tool: string | null) {
            if (this.activeCursorTool === tool) {
                this.$store.dispatch('emg.set-cursor-tool', null)
            } else {
                this.$store.dispatch('emg.set-cursor-tool', tool)
            }
        },
        toggleSidebar (sidebar: string, state?: boolean) {
            const isActive = this.$interface.store.modules.get('emg')!.openSidebar === sidebar
            if (isActive && !state) {
                this.$store.dispatch('emg.set-open-sidebar', null)
            } else {
                this.$store.dispatch('emg.set-open-sidebar', sidebar)
            }
        },
        viewStartChanged (newStart: unknown, oldStart: unknown) {
            this.removeAllOverlayElements(true)
            if (this.dragAction) {
                const startDelta = (newStart as number) - (oldStart as number)
                this.dragAction.dragPos += startDelta
            }
        },
        viewStartUpdated () {
            this.updateDragElement()
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
        // Set default display properties.
        if (!this.RESOURCE.sensitivity) {
            const sensitivity =  this.SETTINGS.sensitivity[this.SETTINGS.sensitivityUnit]
            this.RESOURCE.sensitivity = sensitivity.default*(sensitivity.scale || 1)
        }
        if (!this.RESOURCE.timebase) {
            this.RESOURCE.timebaseUnit = this.SETTINGS.timebaseUnit
            this.RESOURCE.timebase = this.SETTINGS.timebase[this.SETTINGS.timebaseUnit].default
        }
        // Check if we are in epoch mode and adjust view start if needed.
        this.checkEpochMode()
        if (this.isInEpochMode) {
            this.goTo(this.RESOURCE.viewStart)
        }
        // Check timebase scale to use and calculate pixels per second.
        this.timebaseChanged()
    },
    mounted () {
        // Add property update handlers.
        this.RESOURCE.onPropertyChange('activeMontage', this.activeMontageChanged, this.ID)
        this.RESOURCE.onPropertyChange('displayViewStart', this.viewStartUpdated, this.ID)
        this.RESOURCE.onPropertyChange('isActive', () => {
            if (!this.RESOURCE.isActive) {
                // Remove all event listeners before the resource becomes null.
                this.RESOURCE.removeAllEventListeners(this.ID)
            }
        }, this.ID, 'before')
        this.RESOURCE.onPropertyChange('signalCacheStatus', this.signalCacheChanged, this.ID)
        this.RESOURCE.onPropertyChange('timebase', this.timebaseChanged, this.ID)
        this.RESOURCE.onPropertyChange('viewStart', this.viewStartChanged, this.ID)
        // Rewind recording on having reached the end. A cascade keeps its final stack in view, drawn whole once the
        // stop ends the sweep; the normal view returns to the start.
        this.RESOURCE.addEventListener(EmgRecording.EVENTS.AUDIO_PLAYBACK_ENDED, () => {
            this.RESOURCE.rewindAudio()
            if (this.cascadeMontage) {
                return
            }
            if (this.isInEpochMode) {
                this.goTo(0)
            } else {
                this.RESOURCE.viewStart = 0
            }
        }, this.ID)
        // keydown and blur are managed by useBiosignalKeyboard; register keyup here.
        window.addEventListener('keyup', this.handleKeyup, false)
        // Subscribe to actions.
        this.unsubscribeActions = this.$store.subscribeAction((action) => {
            if (action.type === 'emg.set-cascade') {
                this.setCascade(action.payload as boolean)
            } else if (action.type === 'redo-action') {
                this.redoAction()
            } else if (action.type === 'undo-action') {
                this.undoAction()
            }
        })
        // Module properties announce themselves, so these follow the value rather than the
        // action that happened to set it.
        this.addPropertyChangeHandler(`${this.SCOPE}.cursor-tool`, this.cursorToolChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.open-sidebar`, this.openSidebarChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.cascade.rowCount`, this.cascadeRowCountChanged)
        // Init signal cache monitoring.
        this.signalCacheChanged()
    },
    beforeUnmount () {
        this.RESOURCE?.removeAllEventListeners(this.ID)
        window.removeEventListener('keyup', this.handleKeyup, false)
        // Unsubscribe from store
        this.unsubscribe?.()
        this.unsubscribeActions?.()
        this.removePropertyChangeHandlers()
    },
})
</script>

<style scoped>
[data-component="emg-viewer"] {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
}
.main {
    position: absolute;
    inset: 0;
}
.overlay {
    position: absolute;
    top: 0;
    left: 0;
    display: none;
    color: rgba(0, 0, 0, 0);
}
    .selection-bound {
        position: absolute;
        top: 0;
        bottom: 0;
        box-sizing: content-box;
        width: 0;
        pointer-events: none;
    }
    .cursor {
        display: none;
        position: absolute;
        top: 0;
        left: -5px;
        bottom: 0;
        padding: 0 5px;
        cursor: pointer;
    }
        .cursor > div {
            height: 100%;
            pointer-events: none;
        }
    .selection-area {
        position: absolute;
    }
.navigator {
    position: absolute;
    left: 0;
    bottom: 0;
    z-index: 1;
    width: 100%;
}
</style>
