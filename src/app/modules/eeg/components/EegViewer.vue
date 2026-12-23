<template>
    <split-panel-view
        data-component="eeg-viewer"
        orientation="vertical"
        :primary-size-bounds="bottomSlotBounds"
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
                    <div ref="component"
                        class="viewer"
                        @pointerleave="handlePointerLeave($event)"
                    >
                        <plot-y-axis ref="yaxis"
                            :offset="[0, 0, 0, 4]"
                            :width="yAxisWidth"
                            v-on:select-channel="toggleChannelMenu"
                            v-on:toggle-channel="toggleChannelActive"
                        />
                        <div ref="wrapper"
                            class="main"
                            :style="surveyReserveWidth ? `margin-right:${surveyReserveWidth}px` : ''"
                        >
                            <!-- Highlights -->
                            <channel-highlights v-if="overlay"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :secPerPage="viewRange"
                                :SETTINGS="SETTINGS"
                                :viewRange="viewRange"
                            />
                            <!-- Timebase -->
                            <timescale-grid v-if="viewReady"
                                :gridSteps="gridSteps"
                                :pxPerSecond="pxPerSecond"
                                :viewerSize="plotDimensions"
                            />
                            <!--<div ref="timebase" class="timebase"></div>-->
                            <eeg-plot ref="plot" v-if="overlay && viewReady"
                                class="plot"
                                :dimensions="plotDimensions"
                                :epochFocus="epochFocusRange"
                                :globalDrag="activeCursorTool === 'annotate' || activeCursorTool === 'survey'"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :secPerPage="secPerPage"
                                :viewRange="viewRange"
                                :visibleRange="navigatorRange"
                                v-on:double-click="handleDoubleClickOrAnnotate"
                                v-on:go-backward="goBackward"
                                v-on:go-forward="goForward"
                                v-on:go-to="goTo"
                                v-on:loaded="resizeElements"
                                v-on:mouse-click="handlePlotMouseClick"
                                v-on:pointer-down="handlePointerdownOrAnnotate"
                                v-on:pointer-drag="handleDragOrSurvey"
                                v-on:pointer-drag-cancel="handleDragCancelOrSurvey"
                                v-on:pointer-drag-end="handleDragEndOrAnnotate"
                                v-on:pointer-up="handlePointerupOrAnnotate"
                                v-on:plot-navigation="handlePlotNavigation"
                                v-on:plot-updated="handlePlotUpdated"
                                v-on:touch-start="handlePlotTouchStart"
                            />
                            <!-- Cascade-specific overlay (per-row time labels + main-view indicator).
                                 Mounts only when the active montage is a cascade — non-cascade montages
                                 don't need either piece. -->
                            <cascade-overlay v-if="cascadeMontage && viewReady"
                                :montage="cascadeMontage"
                                :plotDimensions="plotDimensions"
                                :pxPerSecond="pxPerSecond"
                            />
                            <!-- Annotations — cascade uses a row-aware read-only renderer; regular
                                 montages use the full-featured (drag, resize, edit) variant. -->
                            <cascade-annotations v-if="cascadeMontage && viewReady"
                                :montage="cascadeMontage"
                                :plotDimensions="plotDimensions"
                                :pxPerSecond="pxPerSecond"
                            />
                            <annotation-labels v-if="!cascadeMontage && overlay && viewReady"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :secPerPage="viewRange"
                                :SETTINGS="SETTINGS"
                                :viewRange="viewRange"
                                v-on:delete-annotation="removeUserEvents"
                                v-on:edit-annotation="editEvent"
                                v-on:open-menu="openEventMenu"
                                v-on:updated="handleEventsUpdated"
                            />
                            <!-- Selected signal segments. Regular montages render one clickable
                                 div per selection; cascade view renders multi-row segments via
                                 CascadeSelections (one bar per affected row, all sharing the same
                                 source selection). -->
                            <template v-if="!cascadeMontage">
                                <div v-for="(_selection, idx) in plotSelections" :key="`drag-selection-${idx}`"
                                    :id="`signal-selection-${idx}`"
                                    class="selection-area"
                                    :style="selectionStyles"
                                    @click="handleSelectionClick(idx)"
                                    @contextmenu.prevent=""
                                ></div>
                            </template>
                            <cascade-selections v-if="cascadeMontage && viewReady"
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
                            <survey-range v-if="survey.range && !surveyPage && overlay && viewReady"
                                :borderLeft="borderWidth.left"
                                :color="surveyColors.fill"
                                :edgeColor="surveyColors.edge"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :range="survey.range"
                                v-on:update="handleSurveyRangeDrag"
                            />
                            <!-- Cursors must come after the plot element to be placed on top of it -->
                            <vertical-cursors ref="cursors"
                                :cascade="cascadeMontage"
                                :overlay="overlay"
                                :pxPerSecond="pxPerSecond"
                                :viewRange="viewRange"
                                v-on:main-cursor-position="handleMainCursorPosition"
                            ></vertical-cursors>
                            <!-- The survey's measures, in the width taken from the plot for them or else laid over the
                                 end of the plot, above the cursors and below the overlay that tracks drags and the
                                 menus and editor that come after it. -->
                            <survey-results v-if="surveyColumnShown"
                                :amplitudeLimit="SETTINGS.tools.surveyRange?.amplitudeLimit ?? 0"
                                :amplitudeMark="SETTINGS.tools.surveyRange?.amplitudeMark ?? 'off'"
                                :amplitudeMode="survey.amplitudeMode"
                                :labelOffset="surveyLabelOffset"
                                :loading="survey.loading"
                                :offPage="surveyOffPage"
                                :rows="survey.rows"
                                :scope="surveyPage ? 'page' : 'range'"
                                :style="surveyReserveWidth ? `right:-${surveyReserveWidth}px` : ''"
                                :width="SURVEY_COLUMN_WIDTH"
                                v-on:show-range="showSurveyRange"
                                v-on:toggle-mode="toggleSurveyAmplitudeMode"
                                v-on:toggle-scope="toggleSurveyScope"
                            />
                            <viewer-overlay ref="overlay"
                            ></viewer-overlay>
                            <context-menu v-if="contextMenu"
                                :context="contextMenu"
                                :homologueOf="getHomologousElectrode"
                                :selectionBound="selectionBound"
                                v-on:action="handleContextMenuAction"
                                v-on:close="closeContextMenu"
                            ></context-menu>
                            <annotation-editor v-if="editingEvents.length"
                                :action="editingEventsMode"
                                :annotation="editingEvents[0]"
                                v-on:exit="exitEventEditor"
                                v-on:save="saveAnnotation"
                            >
                                <template
                                    #codes="{ annotation, applyToGroup, codes, disabled, focusSave, setCode, stamp }"
                                >
                                    <finding-picker
                                        :apply-to-group="applyToGroup"
                                        :available-sensors="recordingSensors"
                                        :code="findingCode(codes)"
                                        :disabled="disabled"
                                        :focus-next="focusSave"
                                        :group-members="findingGroupMembers(codes)"
                                        :measured-frequency="findingFrequency(annotation)"
                                        :recorded-groups="recordingFindingGroups(annotation)"
                                        :sensors="findingSensors(annotation)"
                                        :stamp="stamp"
                                        @change="setFindingCode(setCode, $event)"
                                    ></finding-picker>
                                </template>
                            </annotation-editor>
                            <!-- Video must come after the cursor to stay on top -->
                            <div v-if="RESOURCE.videos.length" ref="videoWrapper"
                                :class="[
                                    'video',
                                    { 'epicv-hidden': !showVideo },
                                ]"
                            >
                                <video ref="video" controls :src="RESOURCE.videos[0].url" />
                            </div>
                            <!-- Windows must come after everything else to stay on top -->
                            <eeg-channel-properties v-if="overlay && menuChannel"
                                :changes="channelsChanged"
                                :channel="menuChannel"
                                :overlay="overlay"
                                :viewerHeight="viewerSize[1]"
                                v-on:close="closeChannelMenu"
                            />
                            <detached-window v-if="overlay && analysisWindow.open && plotSelections.length"
                                :close-label="$t('Close')"
                                :context-class="windowContextClass"
                                :detach-label="$t('Open in a separate window')"
                                :height="analysisWindow.height"
                                :left="analysisWindow.left"
                                name="eeg-analysis-tools"
                                :open="true"
                                :return-label="$t('Return to the page')"
                                title="Signal properties"
                                :top="analysisWindow.top"
                                :width="analysisWindow.width"
                                v-on:close="closeAnalysisWindow"
                                v-on:update:left="analysisWindow.left = $event"
                                v-on:update:top="analysisWindow.top = $event"
                            >
                                <eeg-analysis-tools :key="`eeg-tools-${analysisWindow.nr}`"
                                    :cmPerSec="cmPerSec"
                                    :cursorPos="cursors?.mainCursorPos || 0"
                                    :selectedIdx="selectedIndex"
                                    :selections="plotSelections"
                                    :tab="analysisWindow.tab"
                                    :viewRange="viewRange"
                                    v-on:set-cursor-pos="cursors.setCursorPos"
                                />
                            </detached-window>
                            <detached-window v-if="overlay && reportWindow.category && reportWindow.open"
                                :close-label="$t('Close')"
                                :context-class="windowContextClass"
                                :detach-label="$t('Open in a separate window')"
                                :height="reportWindow.height"
                                :left="reportWindow.left"
                                name="eeg-report"
                                :open="true"
                                resizable
                                :return-label="$t('Return to the page')"
                                title="Report"
                                :top="reportWindow.top"
                                :width="reportWindow.width"
                                v-on:close="toggleReport(false)"
                                v-on:update:height="reportWindow.height = $event"
                                v-on:update:left="reportWindow.left = $event"
                                v-on:update:top="reportWindow.top = $event"
                                v-on:update:width="reportWindow.width = $event"
                            >
                                <dynamic-report-form :key="`eeg-report-${reportWindow.nr}`"
                                    :allow-freetext="false"
                                    :category="reportWindow.category"
                                    :manager="reportSchemaManager"
                                    :tab="reportWindow.tab"
                                />
                            </detached-window>
                            <detached-window v-if="overlay && montageEditorWindow.target !== null"
                                :before-close="montageEditorMayClose"
                                :close-label="$t('Close')"
                                :context-class="windowContextClass"
                                :detach-label="$t('Open in a separate window')"
                                :height="montageEditorWindow.height"
                                :left="montageEditorWindow.left"
                                name="eeg-montage-editor"
                                :open="true"
                                resizable
                                :return-label="$t('Return to the page')"
                                :title="$t('Montage editor')"
                                :top="montageEditorWindow.top"
                                :width="montageEditorWindow.width"
                                v-on:close="closeMontageEditor"
                                v-on:update:height="montageEditorWindow.height = $event"
                                v-on:update:left="montageEditorWindow.left = $event"
                                v-on:update:top="montageEditorWindow.top = $event"
                                v-on:update:width="montageEditorWindow.width = $event"
                            >
                                <montage-editor ref="montageEditor" :key="`montage-editor-${montageEditorWindow.nr}`"
                                    :target="montageEditorWindow.target"
                                    v-on:close="closeMontageEditor"
                                ></montage-editor>
                            </detached-window>
                            <div v-if="(!montageSetupDone || !dataSetupDone) && RESOURCE.state !== 'error'"
                                class="setup"
                            >
                                <div>
                                    <p>{{ $t('Please wait...') }}</p>
                                    <p>{{ setupMessage }}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </template>
                <template v-slot:end>
                    <annotation-sidebar ref="sidebar"
                        :areDeletedEvents="undoableRemoveEvents.length > 0"
                        :availableTabs="sidebarTabs"
                        class="sidebar"
                        :open="sidebarOpen === 'annotations'"
                        :selections="plotSelections"
                        :tab="sidebarTab"
                        :visibleRange="navigatorRange"
                        v-on:close="hideSideDrawer"
                        v-on:create-events="createEvents"
                        v-on:remove-event="removeUserEvents"
                        v-on:tab-changed="selectDrawerTab"
                        v-on:undo-remove="undoRemoveEvents"
                    ></annotation-sidebar>
                    <montage-groups-sidebar v-if="sidebarOpen === 'montage-groups'"
                        class="sidebar"
                    ></montage-groups-sidebar>
                </template>
            </split-panel-view>
        </template>
        <template v-slot:end>
            <div class="bottom-stack">
                <!-- Mount the trend strip whenever the user has toggled it on, regardless of
                     whether there is currently enough space to show it. Toggling visibility via
                     `v-if` from `effectiveTrendVisible` here creates a layout feedback loop:
                     unmounting changes the bottom slot's intrinsic content size, wa-split-panel
                     re-emits `wa-reposition`, `handleNavigatorResize` writes back into
                     `navigatorHeight`, the threshold check flips again, and the component remounts
                     — repeating forever. Using flex-basis 0 when the strip is "effectively
                     hidden" keeps it mounted but visually collapsed. -->
                <eeg-trend v-if="trendVisible"
                    v-show="effectiveTrendVisible"
                    class="trend"
                    :controlsOpen="controlsOpen"
                    :displayMode="effectiveTrendDisplayMode"
                    :height="effectiveTrendVisible ? trendHeight : 0"
                    :style="{ flex: `0 0 ${effectiveTrendVisible ? trendHeight : 0}px` }"
                    :visibleRange="navigatorRange"
                    :width="viewerSize[0]"
                    ref="trend"
                    v-on:navigation="handlePlotNavigation"
                    v-on:toggle-controls="handleTrendToggleControls"
                />
                <eeg-navigator ref="navigator"
                    class="navigator"
                    :controlsOpen="controlsOpen"
                    :cursorPos="cursors?.mainCursorPos || 0"
                    :height="actualNavigatorHeight"
                    :selectionBound="selectionBound"
                    :style="{ flex: `0 0 ${actualNavigatorHeight}px` }"
                    :visibleRange="navigatorRange"
                    :width="viewerSize[0]"
                    v-on:backward="goBackward"
                    v-on:forward="goForward"
                    v-on:loaded="resizeElements"
                    v-on:navigation="handlePlotNavigation"
                    v-on:toggle-controls="handleNavigatorToggleControls"
                />
            </div>
        </template>
    </split-panel-view>
</template>

<script lang="ts">
import { computed, defineComponent, PropType, reactive, Ref, ref, toRef } from 'vue'
import { T } from '#i18n'
import { settingsColorToRgba } from '@epicurrents/core/util'
import { presentedMontage, presentedSensitivity, setupPresentation, useEegContext } from '../'
import { useStore } from 'vuex'
import { NUMERIC_ERROR_VALUE } from '@epicurrents/core/util'
import { NO_POINTER_BUTTON_DOWN } from '#util'
import { EventScopes } from '@epicurrents/core'
import { InterfaceEvents } from '#events/EventTypes'
import { Log } from 'scoped-event-log'
import type {
    AnnotationEventTemplate,
    BiosignalAnnotationEvent,
    BiosignalCascadeMontage,
    BiosignalChannel,
    ChannelPositionProperties,
    MontageChannel,
    SettingsColor,
} from '@epicurrents/core/types'
import type { SignalSelectionLimit } from '#types/interface'
import { channelLayoutFromSettings, isChannelLayoutSetting } from '#app/views/biosignal/channelLayout'
import { useBiosignalAnalysis } from '#app/views/biosignal/useBiosignalAnalysis'
import { useBiosignalAnnotations } from '#app/views/biosignal/useBiosignalAnnotations'
import { useBiosignalAnnotationEditor } from '#app/views/biosignal/useBiosignalAnnotationEditor'
import { useBiosignalKeyboard } from '#app/views/biosignal/useBiosignalKeyboard'
import { useBiosignalLayout } from '#app/views/biosignal/useBiosignalLayout'
import { useBiosignalNavigation } from '#app/views/biosignal/useBiosignalNavigation'
import { TREND_REGISTRY } from '../trends'
import { useBiosignalPointer } from '#app/views/biosignal/useBiosignalPointer'
import { MIN_SURVEY_LENGTH, useChannelSurvey } from '#app/views/biosignal/useChannelSurvey'
import { isChromatic, traceColor } from '../traceColor'
import type { ContextMenuContext } from '#types/interface'
import { EegEvent, getHomologousElectrode, HED_STANDARD, loadHedScoreIndex } from '@epicurrents/eeg-module'
import type { PlotSelection } from '#app/views/biosignal/types'
import { registerCodeGrouper } from '#app/views/biosignal/eventGroups'
import type { HedScoreTermIndex } from '@epicurrents/eeg-module/types'
import type { HedScorePolicy } from '../types'
import { eventDisplayName, registerCodeNamer } from '#app/views/biosignal/eventNames'
import { CursorEventAnnouncer } from '#app/views/biosignal/cursorEvents'
import { cursorEventMatcher, needsHedIndex } from '../cursorEvents'
import { findingPolicy, hedFindingName } from '../findings'
import {
    canonicalElectrode,
    findingGroupOf,
    groupedFindingCode,
    hedTagLabels,
    nextFindingGroup,
    recordedFindingGroups,
    relocatedFindingCode,
} from '../findingProperties'
import { runtime } from '#app/modules/eeg'
import { getPreviousMontage, pinnedMontageSlots, syncUserMontages, watchRecordingMontages } from '../userMontages'
import CANONICAL_ELECTRODES from '../canonical-electrodes.json'
import { frequencyMeasurementWithin } from '#app/views/biosignal/measurements'

// A coded finding names its event when the reader types no label, lists its tags for the event's tooltip, and groups
// it with the other occurrences of its finding.
registerCodeNamer(HED_STANDARD, hedFindingName, hedTagLabels)
registerCodeGrouper(HED_STANDARD, findingGroupOf)

/**
 * The codes of an event as a record. An event created from a class template may carry an empty array, which holds none.
 * @param event - The event.
 */
const codesOf = (event: BiosignalAnnotationEvent): Record<string, number | string> =>
    Array.isArray(event.codes) ? {} : event.codes

// Persists the user's last explicit trend-strip state per resource across remounts.
// Keyed by resource id; only populated after the first unmount so a first-ever visit
// falls back to the hasTrends auto-restore heuristic.
const trendVisibilityByResource = new Map<string, boolean>()
import type { SignalHighlight } from '#types/plot'

// Child components
import { appContextClass } from '#app/appContextClass'
import AnnotationLabels from '#app/views/biosignal/overlays/AnnotationLabels.vue'
import AnnotationEditor from '#app/views/biosignal/overlays/AnnotationEditor.vue'
import AnnotationSidebar from '#app/views/biosignal/sidebars/AnnotationSidebar.vue'
import MontageGroupsSidebar from '#app/views/biosignal/sidebars/MontageGroupsSidebar.vue'
import MontageEditor from '../montageEditor/MontageEditor.vue'
import CascadeAnnotations from '#app/views/biosignal/overlays/CascadeAnnotations.vue'
import CascadeOverlay from '#app/views/biosignal/overlays/CascadeOverlay.vue'
import CascadeSelections from '#app/views/biosignal/overlays/CascadeSelections.vue'
import ChannelHighlights from '#app/views/biosignal/overlays/ChannelHighlights.vue'
import ContextMenu from '#app/views/biosignal/overlays/ContextMenu.vue'
import DetachedWindow from '#app/windows/DetachedWindow.vue'
import DynamicReportForm from '#components/report/components/DynamicReportForm.vue'
import EegAnalysisTools from './overlays/EegAnalysisTools.vue'
import EegChannelProperties from './overlays/EegChannelProperties.vue'
import EegNavigator from './EegNavigator.vue'
import EegPlot from './EegPlot.vue'
import EegTrend from './EegTrend.vue'
import FindingPicker from './overlays/FindingPicker.vue'
import PlotYAxis from '#app/views/biosignal/plots/PlotYAxis.vue'
import SplitPanelView from '#root/src/app/views/SplitPanelView.vue'
import SurveyRange from '#app/views/biosignal/overlays/SurveyRange.vue'
import SurveyResults from '#app/views/biosignal/overlays/SurveyResults.vue'
import TimescaleGrid from '#app/views/biosignal/overlays/TimescaleGrid.vue'
import VerticalCursors from '#app/views/biosignal/overlays/VerticalCursors.vue'
import ViewerOverlay, { type PointerEventOverlay } from '#app/overlays/PointerEventOverlay.vue'
import { eventChannelNames, groupSelectionsBySpan } from '#app/views/biosignal/eventChannels'
import type { default as WaSplitPanel } from '@awesome.me/webawesome/dist/components/split-panel/split-panel.js'
import { SchemaManager } from '#root/src/components/report'

/** What a copy of an annotation takes from it: its class and codes, not its text, which describes the one instance. */
type AnnotationCopy = {
    class: string
    codes: Record<string, number | string>
    /** The ids of the annotations copied, which join the finding group their copies are made in. */
    sources?: string[]
}

/**
 * Where a copy goes: the channels it is drawn on, none for a global one, and its span; an instant starts and ends
 * together.
 */
type CopyTarget = {
    channels: string[]
    range: number[]
}

/** Width of the channel survey's column of measures over the end of the plot, in pixels. */
const SURVEY_COLUMN_WIDTH = 140
const NAVIGATOR_MIN_HEIGHT = 75   // natural navigator strip height (px)
const TREND_MIN_HEIGHT = 40       // below this the strip auto-hides; navigator takes full slot
const TREND_SUPERIMPOSE_HEIGHT = 80  // below this the strip forces 'superimposed' display
const TREND_DEFAULT_HEIGHT = 110  // extra space added to the bottom slot when trend toggles on

export default defineComponent({
    name: 'EegViewer',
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
        CascadeOverlay,
        CascadeSelections,
        ChannelHighlights,
        ContextMenu,
        DetachedWindow,
        DynamicReportForm,
        EegAnalysisTools,
        EegChannelProperties,
        EegNavigator,
        EegPlot,
        EegTrend,
        FindingPicker,
        MontageEditor,
        MontageGroupsSidebar,
        PlotYAxis,
        SplitPanelView,
        SurveyRange,
        SurveyResults,
        TimescaleGrid,
        VerticalCursors,
        ViewerOverlay,
    },
    setup (props) {
        const store = useStore()
        const viewerSize = toRef(props, 'viewerSize') as Ref<number[]>
        const activeCursorTool = ref(null as string | null)
        const activeSelection = ref(null as PlotSelection | null)
        const channelsChanged = ref(0)
        // Bumped by `activeMontageChanged` so the `cascadeMontage` computed has a tracked
        // dependency to invalidate on. `RESOURCE.activeMontage` is a plain getter on an
        // EventTarget-extended asset (not a Vue-reactive property), so without this trigger
        // Vue would cache the first result of `cascadeMontage` and never re-evaluate —
        // leaving CascadeOverlay / CascadeAnnotations / CascadeSelections mounted after
        // switching back to a regular montage.
        const activeMontageVersion = ref(0)
        const cmPerSec = ref(0)
        // Whether the press on the plot closed an overlay, in which case the annotate tool takes its click no further.
        const closingPress = ref(false)
        const contextMenu = ref(null as ContextMenuContext | null)
        // Whether Ctrl is held, during which the annotate tool collects selections for one annotation.
        const ctrlHeld = ref(false)
        const dataSetupDone = ref(false)
        const dragAction = ref(null as null | {
            /**
             * Pointer button that initiated the drag operation.
             * Only actions from the left and right mouse buttons are registered.
             */
            button: 0 | 2 | typeof NO_POINTER_BUTTON_DOWN
            /** Channel over which the drag operation started or null if this is a recording level (global) action. */
            channelProps: ChannelPositionProperties | null
            /** Range index (0 or 1) of the active drag position. */
            dragging: 0 | 1
            /** Drag active (cursor) position as recording time in seconds. */
            dragPos: number
            /** Drag element position as pixels from the left edge of the overlay. */
            fromLeft: number
            /** Drag element position as pixels from the right edge of the overlay. */
            fromRight: number
            /** Drag start position as recording time in seconds. */
            startPos: number
        })
        const dragButton = ref(NUMERIC_ERROR_VALUE)
        const editingEvents = ref([] as BiosignalAnnotationEvent[])
        const editingEventsMode = ref('new' as 'new' | 'edit')
        // The annotation last saved from the editor, which the repeat key copies.
        const lastAnnotation = ref(null as AnnotationCopy | null)
        // The annotation the annotate tool stamps, until the tool is turned off.
        const stamping = ref(null as AnnotationCopy | null)
        const lastCacheEnd = ref(0)
        const lastVideoTime = ref(0)
        const menuChannel = ref(null as MontageChannel | null)
        /** Whether the host's extra montages are still being added to the resource.
         *
         *  Separate from `montageSetupDone`, which reports that the *default* montages are in place
         *  and drives the setup message. The extras are added after that point and one `await` at a
         *  time, so between the two the montage list exists but is not yet the list the user's
         *  default is chosen from. Keeping them separate is what lets a recording become available
         *  on its default montages while the choice still waits for the whole list.
         *
         *  Only the choice may wait on this, never the recording's availability, and that holds
         *  because the wait is bounded: `extraMontages` reaches the settings as resolved templates,
         *  so the loop builds from what it already has. A host may configure a montage as a URL,
         *  but `applyConfiguration` fetches it before any recording exists — the settings type
         *  admits no string. Acquiring a network fetch inside the loop would stall the montage
         *  choice behind it. */
        const extraMontagesPending = ref(false)
        const montageSetupDone = ref(false)
        const pointerDownPoint = reactive({ x: NUMERIC_ERROR_VALUE, y: NUMERIC_ERROR_VALUE })
        const navigatorHeight = ref(NAVIGATOR_MIN_HEIGHT)
        const trendVisible = ref(false)
        // Controls-bar open state shared between navigator and trend. Initialised open on touch
        // devices (where controls are harder to discover) and closed otherwise.
        const isTouchScreen = 'ontouchstart' in window || window.navigator.maxTouchPoints > 0
        const controlsOpen = ref(isTouchScreen)
        const nextAnimationFrame = 0
        const onnxContinue = ref(false)
        const onnxHighlights = reactive([] as SignalHighlight[])
        const plotSelections = reactive([] as PlotSelection[])
        const recordingReady = ref(false)
        const reportSchemaManager = new SchemaManager()
        const montageEditorWindow = reactive({
            height: Math.min(window.innerHeight*0.8, 640),
            left: Math.max(0, window.innerWidth/2 - 480),
            /** Changed each time the editor opens, so that it starts afresh. */
            nr: 0,
            /** What the editor is open on, null while it is closed; see the `montage-editor` module property. */
            target: null as string | null,
            top: window.innerHeight*0.08,
            width: Math.min(window.innerWidth*0.9, 960),
        })
        const montageEditor = ref(null as InstanceType<typeof MontageEditor> | null)
        const reportWindow = reactive({
            category: null as string | null,
            height: window.innerHeight*0.85,
            left: window.innerWidth / 2 - 400,
            /** Update the number each time the analysis window is opened to discard any cached data. */
            nr: 0,
            open: false,
            tab: 'routine',
            top: window.innerHeight*0.05,
            width: 800,
        })
        const resolvePlotUpdate = ref(null as ((result: any) => void) | null)
        const secPerPage = ref(0)
        const selectedIndex = ref(0)
        const selectionBound = ref(null as SignalSelectionLimit | null)
        const setupMessage = ref('')
        const showVideo = ref(true)
        const sidebarOpen = ref(null as string | null)
        const sidebarTab = ref('events')
        const sidebarWidth = ref(350)
        const viewReady = ref(props.viewerSize[0] > 0 && props.viewerSize[1] > 0)
        const yAxisWidth = ref(80)
        // Template refs
        const component = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const cursors = ref<InstanceType<typeof VerticalCursors>>() as Ref<InstanceType<typeof VerticalCursors>>
        const navigator = ref<InstanceType<typeof EegNavigator>>() as Ref<InstanceType<typeof EegNavigator>>
        const trend = ref<InstanceType<typeof EegTrend>>() as Ref<InstanceType<typeof EegTrend>>
        const overlay = ref<PointerEventOverlay>() as Ref<PointerEventOverlay>
        const panel = ref<WaSplitPanel>() as Ref<WaSplitPanel>
        const plot = ref<InstanceType<typeof EegPlot>>() as Ref<InstanceType<typeof EegPlot>>
        const sidebar = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        //const timebase = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const video = ref<HTMLVideoElement>() as Ref<HTMLVideoElement>
        const videoWrapper = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const wrapper = ref<HTMLDivElement>() as Ref<HTMLDivElement>
        const yaxis = ref<InstanceType<typeof PlotYAxis>>() as Ref<InstanceType<typeof PlotYAxis>>
        // Pointer interaction handlers
        const pointerLeaveHandlers = ref([]) as Ref<((event?: PointerEvent) => void)[]>
        // Unsubscribe from store actions
        const unsubscribeActions = ref(null as (() => void) | null)
        // Unsubscribe from interface-scoped settings-change events on the event bus.
        const unsubscribeSettings = ref(null as (() => void) | null)
        // Unsubscribe from interface-scoped focused-epoch requests on the event bus.
        const unsubscribeEpochRequest = ref(null as (() => void) | null)
        // Unsubscribe from interface-scoped step-epoch commands on the event bus.
        const unsubscribeStepEpoch = ref(null as (() => void) | null)
        const unsubscribeUserMontages = ref(null as (() => void) | null)
        // ── Composable setup ─────────────────────────────────────────────────
        const eegCtx = useEegContext(store, 'EegViewer')
        const channelSurvey = useChannelSurvey(
            eegCtx.RESOURCE,
            () => {
                // A host may supply settings without `tools.surveyRange`; the defaults stand in so the viewer mounts.
                const survey = eegCtx.SETTINGS.tools.surveyRange as Partial<typeof eegCtx.SETTINGS.tools.surveyRange>
                return {
                    amplitude: survey?.amplitudeMode === 'rms' ? 'rms' : 'peak-to-peak',
                    bands: eegCtx.SETTINGS.frequencyBands,
                    maxFrequency: survey?.maxFrequency ?? 30,
                    minFrequency: survey?.minFrequency ?? 0.5,
                }
            },
            'EegViewer',
            // A row is shown in its channel's trace colour, where the trace has one.
            (channel) => {
                const color = traceColor(channel, eegCtx.SETTINGS.trace, !eegCtx.RESOURCE.activeMontage)
                return isChromatic(color) ? settingsColorToRgba(color, 1) : null
            },
            // EEG rhythms and amplitudes are what the survey's measures are read as, and MEG sensors are read alike;
            // other signals show none.
            (channel) => channel.modality === 'eeg' || channel.modality === 'meg',
        )
        /**
         * A survey range being drawn on the plot, with the range it replaces, which is restored when the drag is
         * cancelled or too short; null while none is drawn.
         */
        const surveyDrag = ref(null as null | { replaces: [number, number] | null })
        /**
         * The survey settings its measures depend on, as last measured with, so that a change to a setting that only
         * shows them, such as the amplitude mark, does not measure again.
         */
        const surveyMeasuredWith = ref('')
        /** Bumped when the drawn view moves, since the resource's view start is not reactive. */
        const displayViewVersion = ref(0)
        /**
         * Whether the survey measures the visible page, its column fixed in place with the cursor tool left free,
         * rather than a range drawn with the survey tool.
         */
        const surveyPage = ref(false)
        /** Whether the survey's column is shown: while the survey tool is on or the survey measures the page. */
        const surveyColumnShown = computed(() => activeCursorTool.value === 'survey' || surveyPage.value)
        // With a fixed page length the column takes its width from the plot, which fits the page into what is left, so
        // that the page keeps its length and its boundaries.
        const surveyReserveWidth = computed(() => surveyColumnShown.value && secPerPage.value ? SURVEY_COLUMN_WIDTH : 0)
        // With a physical timescale the column lies over the end of the plot instead, which leaves the timescale as it
        // is and hides that end of the page, so paging steps by what is left uncovered.
        const plotCoverWidth = computed(() => {
            return surveyColumnShown.value && !secPerPage.value ? SURVEY_COLUMN_WIDTH : 0
        })
        const plotXOffset = computed(() => yAxisWidth.value + surveyReserveWidth.value)
        const layout = useBiosignalLayout(
            eegCtx.SETTINGS,
            viewerSize,
            secPerPage,
            sidebarOpen,
            sidebarWidth,
            { plot, navigator },
            cursors as Ref<{ updateCursors(): void } | undefined>,
            plotXOffset,
            navigatorHeight,
            cmPerSec,
            () => (store.state as any).INTERFACE.app.screenPPI,
            plotCoverWidth,
        )
        const { borderWidth, pxPerSecond, viewRange, visibleRange } = layout
        // Navigator-side range: the seconds of the recording currently on screen across the *whole*
        // viewer (vs. visibleRange, which describes one renderer page). For a cascade montage with N
        // rows of pageLength seconds each, the user actually sees `rowCount * pageLength` seconds —
        // that's what the navigator viewbox should span and what click-to-center should bracket.
        // Falls back to `visibleRange` for regular montages (pageStep is null) so the existing
        // single-page semantics are preserved.
        const navigatorRange = computed(() => {
            // Read visibleRange first to introduce a reactive dependency. `pageStep` is a plain
            // value on the (non-reactive) montage object and wouldn't trigger re-evaluation on
            // its own — but it co-changes with visibleRange in every relevant transition
            // (`activeMontageChanged` calls `timebaseChanged` which updates `secPerPage` → updates
            // `visibleRange`).
            const fallback = visibleRange.value
            const step = eegCtx.RESOURCE.activeMontage?.pageStep
            return typeof step === 'number' && step > 0 ? step : fallback
        })
        const annoEditor = useBiosignalAnnotationEditor(eegCtx.RESOURCE, editingEvents, editingEventsMode)

        const analysis = useBiosignalAnalysis(eegCtx.RESOURCE, plotSelections, 'EegViewer')

        const nav = useBiosignalNavigation(
            eegCtx.RESOURCE,
            eegCtx.SETTINGS,
            navigatorRange,
            (position, _goTo) => {
                // Centre on the user-visible reach so cascade montages park N rows around the
                // clicked time rather than just one row.
                eegCtx.RESOURCE.viewStart = Math.max(Math.floor(position - navigatorRange.value/2), 0)
            },
            video,
        )

        // Absolute time range of the focused epoch when centered (semi-epoch) display is
        // active, else null. `secPerPage` is read as the reactive trigger: it changes on
        // every epoch-geometry setting (display / contextEpochs / epochLength), which the
        // SETTINGS proxy would not otherwise surface to a computed.
        const epochFocusRange = computed<[number, number] | null>(() => {
            void secPerPage.value
            const epochMode = eegCtx.SETTINGS.epochMode
            if (!nav.isInEpochMode.value || epochMode?.display !== 'centered') {
                return null
            }
            const epochLength = epochMode?.epochLength ?? 0
            if (epochLength <= 0) {
                return null
            }
            const start = nav.epochStart.value + nav.focusedEpoch.value * epochLength
            return [start, start + epochLength]
        })

        const pointer = useBiosignalPointer({
            resource: eegCtx.RESOURCE,
            settings: eegCtx.SETTINGS,
            activeCursorTool,
            activeSelection,
            borderWidth,
            contextMenu,
            cursors: cursors as Ref<{ disable: () => void, enable: () => void, setCursorPos: (n: number) => void }>,
            dragAction,
            overlay,
            plotSelections,
            pointerLeaveHandlers: pointerLeaveHandlers.value,
            pxPerSecond,
            resolvePlotUpdate,
            selectedIndex,
            selectionBound,
            visibleRange: viewRange,
            wrapper,
            onCloseAnalysis: analysis.closeAnalysisWindow,
            onExitEditor: annoEditor.exitEventEditor,
            onOpenAnalysis: () => analysis.openAnalysisWindow(),
        })

        const keyboard = useBiosignalKeyboard(
            [
                // The user montage slots are listed before the core montages, since they take the same keys with
                // Shift held and the first match wins.
                'userMontage1', 'userMontage2', 'userMontage3', 'userMontage4', 'userMontage5', 'userMontage6',
                'userMontage7', 'userMontage8', 'userMontage9',
                'annotation', 'examine', 'fft', 'inspect', 'montage1', 'montage2', 'montage3',
                'montage4', 'montageRotate', 'notch', 'repeat', 'report', 'survey', 'topogram',
            ],
            eegCtx.SETTINGS,
            () => (store.state as any).INTERFACE.app.reservedKeys,
            () => (store.state as any).INTERFACE.app.hotkeyAltOrOpt,
            () => {
                const collecting = ctrlHeld.value && plotSelections.length > 0
                if (activeCursorTool.value === 'annotate' && (dragAction.value || collecting)) {
                    // Escape cancels a drag or a Ctrl collection in progress, and keeps the tool.
                    pointer.removeAllDragElements(true)
                    if (activeSelection.value) {
                        activeSelection.value.canceled = true
                    }
                    dragAction.value = null
                    cursors.value?.enable()
                    return
                }
                store.dispatch('eeg.set-cursor-tool', null)
                analysis.closeAnalysisWindow()
                const activeChans = eegCtx.RESOURCE.activeMontage?.channels.filter((c: any) => c?.isActive) || []
                if (
                    menuChannel.value && activeChans.length === 1
                    && (activeChans[0] as any)?.id === menuChannel.value.id
                ) {
                    (menuChannel.value as any).isActive = false
                }
                menuChannel.value = null
                contextMenu.value = null
                pointer.hideAllDragElements()
                store.dispatch('eeg.set-open-sidebar', null)
                annoEditor.exitEventEditor()
                stamping.value = null
                pointer.removeAllDragElements(true)
                if (activeSelection.value) {
                    activeSelection.value.canceled = true
                }
                dragAction.value = null
                selectionBound.value = null
            }
        )

        /** The events under the main cursor, announced for a view beside the recording, with the index they need. */
        const cursorEvents = new CursorEventAnnouncer()
        const cursorEventIndex = { loading: false, value: null as HedScoreTermIndex | null }

        return {
            activeCursorTool,
            activeSelection,
            activeMontageVersion,
            cursorEventIndex,
            cursorEvents,
            channelsChanged,
            closingPress,
            cmPerSec,
            contextMenu,
            ctrlHeld,
            dataSetupDone,
            dragAction,
            dragButton,
            editingEvents,
            editingEventsMode,
            epochFocusRange,
            lastAnnotation,
            lastCacheEnd,
            lastVideoTime,
            menuChannel,
            pointerDownPoint,
            navigatorHeight,
            nextAnimationFrame,
            onnxContinue,
            onnxHighlights,
            navigatorRange,
            recordingReady,
            reportSchemaManager,
            reportWindow,
            /** Alternative to the dynamic cm per second. */
            secPerPage,
            /** Index of the plot selection that was last clicked. */
            selectedIndex,
            selectionBound,
            showVideo,
            sidebarOpen,
            sidebarTab,
            sidebarWidth,
            plotSelections,
            trendVisible,
            viewReady,
            yAxisWidth,
            controlsOpen,
            // Template refs
            component,
            cursors,
            navigator,
            trend,
            overlay,
            panel,
            plot,
            extraMontagesPending,
            montageEditor,
            montageEditorWindow,
            montageSetupDone,
            setupMessage,
            sidebar,
            stamping,
            //timebase,
            video,
            videoWrapper,
            wrapper,
            yaxis,
            // Handlers
            pointerLeaveHandlers,
            // Unsubscribers
            unsubscribeSettings,
            unsubscribeEpochRequest,
            unsubscribeStepEpoch,
            unsubscribeUserMontages,
            unsubscribeActions,
            // Imported methods
            getHomologousElectrode,
            settingsColorToRgba,
            resolvePlotUpdate,
            // Scope properties
            ...eegCtx,
            // Composables
            ...useBiosignalAnnotations(eegCtx.RESOURCE),
            ...layout,
            ...annoEditor,
            ...analysis,
            analysisWindow: analysis.analysisWindow,
            ...nav,
            ...keyboard,
            hotkeyEvents: keyboard.hotkeyEvents,
            modKey: keyboard.modKey,
            ...pointer,
            ...channelSurvey,
            displayViewVersion,
            surveyDrag,
            surveyColumnShown,
            surveyMeasuredWith,
            surveyPage,
            surveyReserveWidth,
            SURVEY_COLUMN_WIDTH,
        }
    },
    watch: {
        // Publish the focused epoch whenever the centered-view geometry changes (entering or
        // leaving centered display, or paging between epochs). `epochFocusRange` re-evaluates
        // only on those transitions, so this fires exactly once per real change.
        epochFocusRange () {
            this.emitFocusedEpoch()
        },
        // The annotate tool's tooltip names the annotation it stamps.
        stampName (name: string) {
            this.$store.dispatch('eeg.set-annotation-stamp', name || null)
        },
        // The plot is laid out again in the width left to it once the column has taken or returned its own.
        surveyReserveWidth () {
            this.$nextTick(() => {
                this.resizeElements()
            })
        },
        viewerSize (value) {
            if (!this.viewReady && value[0] > 0 && value[1] > 0) {
                this.viewReady = true
            }
            if (!value || !value[0] || !value[1]) {
                return
            }
            // resizeElements updates plotDimensions and recomputes pxPerSecond
            // atomically; see useBiosignalLayout.ts.
            this.resizeElements()
        },
        // The page survey measures what is left of the page uncovered, which a resize or the sidebar changes.
        visibleRange () {
            this.measureSurveyPage('dragging')
        },
    },
    computed: {
        /** Bottom split-panel slot bounds (navigator + optional trend). When the trend is hidden
         *  the navigator is the only occupant and the layout doesn't support a resizable
         *  compartment — pin min === max so the divider becomes a no-op (handled by
         *  `SplitPanelView` via wa-split-panel's `disabled` and a hidden divider). */
        bottomSlotBounds (): [string, string] {
            return this.trendVisible
                ? [`${NAVIGATOR_MIN_HEIGHT}px`, '40%']
                : [`${NAVIGATOR_MIN_HEIGHT}px`, `${NAVIGATOR_MIN_HEIGHT}px`]
        },
        /**
         * Index of the currently-active selection within `plotSelections`. Used by the cascade
         * selection overlay to flag which set of row segments is the live drag (vs. finalised
         * historical selections that the user might be cycling between).
         */
        cascadeActiveSelectionIdx (): number {
            if (!this.activeSelection) {
                return -1
            }
            return this.plotSelections.indexOf(this.activeSelection)
        },
        /**
         * True while the view shows a focused epoch with faded context (centered semi-epoch
         * review). Number keys label the focused epoch in this mode, so montage-switch hotkeys
         * on the same keys are suppressed.
         */
        inCenteredEpochReview (): boolean {
            return this.isInEpochMode && this.SETTINGS.epochMode?.display === 'centered'
        },
        /**
         * Active montage narrowed to `BiosignalCascadeMontage` when it actually is one. Drives
         * `CascadeOverlay` mounting and the cascade-aware branch in the double-click handler.
         * Reads `activeMontageVersion` so Vue invalidates the cached result whenever
         * `activeMontageChanged` fires — without that read the computed has no reactive deps
         * (`RESOURCE.activeMontage` is a plain getter) and the cascade overlays survive the
         * switch back to a regular montage.
         */
        cascadeMontage (): BiosignalCascadeMontage | null {
            void this.activeMontageVersion
            const active = this.RESOURCE.activeMontage
            if (active?.isCascade) {
                return active as BiosignalCascadeMontage
            }
            return null
        },
        isOnlyMenuChannelActive (): boolean {
            if (this.menuChannel) {
                const activeChans = (this.RESOURCE.activeMontage?.channels || []).filter(c => c?.isActive)
                if (activeChans.length === 1 && activeChans[0]?.id === this.menuChannel.id) {
                    return true
                }
            }
            return false
        },
        pointerDragThreshold (): number {
            // Require at least 5 mm (~0.2 inches) of pointer movement to register a drag event
            return this.$store.state.INTERFACE.app.screenPPI/5
        },
        /**
         * The canonical labels of the scalp electrodes the recording has, in the standard's order: the locations a
         * finding can be given.
         */
        recordingSensors (): string[] {
            const present = new Set<string>()
            for (const channel of this.RESOURCE.recordMontage?.channels ?? []) {
                const label = canonicalElectrode(channel?.label ?? '') ?? canonicalElectrode(channel?.name ?? '')
                if (label) {
                    present.add(label)
                }
            }
            return CANONICAL_ELECTRODES.electrodes.filter(label => present.has(label))
        },
        /** The name of the annotation being stamped, as its events are listed. */
        stampName (): string {
            if (!this.stamping) {
                return ''
            }
            return eventDisplayName(
                { ...this.stamping, label: '' },
                this.SETTINGS.annotations.classes,
                label => this.$t(label),
            )
        },
        /** The survey range's fill, and its edges in the same colour at full opacity. */
        surveyColors (): { edge: string, fill: string } {
            const color = this.SETTINGS.tools.surveyRange?.color ?? [0.2, 0.5, 0.9, 0.12] as SettingsColor
            return { edge: settingsColorToRgba(color, 1), fill: settingsColorToRgba(color) }
        },
        /** Distance above a channel's baseline where its survey row starts, in pixels, to match the label column. */
        surveyLabelOffset (): number {
            return 12 - (this.SETTINGS.border.bottom?.width || 0) - (this.SETTINGS.border.top?.width || 0)
        },
        /** Whether none of the survey range is on the drawn page. */
        surveyOffPage (): boolean {
            void this.displayViewVersion
            const range = this.survey.range
            if (!range || this.surveyPage) {
                return false
            }
            // What the column and the sidebar cover is not on the page.
            const start = this.RESOURCE.displayViewStart
            return range[1] <= start || range[0] >= start + this.visibleRange
        },
        sidebarTabs (): string[] {
            return this.RESOURCE.annotationsLocked
                ? ['events']
                : ['create', 'events']
        },
        /** The time grid of the recording's setup presentation, if it has one. */
        gridSteps (): [number, number][] {
            return setupPresentation(this.SETTINGS, this.RESOURCE.setup?.name)?.gridSteps ?? []
        },
        /** Height the trend strip would receive given the current bottom-slot size. */
        trendHeight (): number {
            return Math.max(0, this.navigatorHeight - NAVIGATOR_MIN_HEIGHT)
        },
        /** Whether the trend strip is shown right now. Even when `trendVisible` is true, the strip
         *  collapses when the user drags the bottom slot below the navigator + min trend height. */
        effectiveTrendVisible (): boolean {
            return this.trendVisible && this.trendHeight >= TREND_MIN_HEIGHT
        },
        /** When the user compresses the strip below the superimpose threshold, force the
         *  superimposed mode regardless of the configured display mode so all bands stay visible. */
        effectiveTrendDisplayMode (): 'separate' | 'superimposed' | null {
            if (!this.effectiveTrendVisible) {
                return null
            }
            if (this.trendHeight < TREND_SUPERIMPOSE_HEIGHT) {
                return 'superimposed'
            }
            return null
        },
        /** Height to pass to the navigator. When the trend is hidden, the navigator owns the full
         *  bottom slot; when the trend is visible, the navigator stays at its minimum height and
         *  the trend takes the rest. */
        actualNavigatorHeight (): number {
            return this.effectiveTrendVisible ? NAVIGATOR_MIN_HEIGHT : this.navigatorHeight
        },
        /** The application root's classes, which the content of a detached window keeps. */
        windowContextClass (): string[] {
            return appContextClass(this.$store.state.APP.view)
        },
    },
    methods: {
        /**
         * Re-derive the horizontal scale and lay the elements out again.
         */
        screenPpiChanged () {
            this.$nextTick(() => {
                this.calculatePxPerSecond()
                this.resizeElements()
            })
        },
        /**
         * Lay the elements out again against the changed grid geometry.
         */
        gridChanged () {
            this.$nextTick(() => {
                this.resizeElements()
            })
        },
        /**
         * The matcher for the events the `cursorEvents` setting names. A HED code needs the HED-SCORE index to count a
         * term's descendants; the first call that needs it starts loading it and matches on the listed terms alone
         * until it arrives, when the events under the cursor are announced again.
         */
        cursorEventMatcher () {
            const codes = this.SETTINGS.cursorEvents?.codes
            const index = this.cursorEventIndex
            if (needsHedIndex(codes) && !index.value && !index.loading) {
                index.loading = true
                loadHedScoreIndex().then(loaded => {
                    index.value = loaded
                    this.cursorEvents.refresh(this.cursorEventMatcher())
                }).catch(error => {
                    Log.warn(
                        ['Could not load the HED-SCORE index for the events under the cursor.', String(error)],
                        this.$options.name!,
                    )
                }).finally(() => {
                    index.loading = false
                })
            }
            return cursorEventMatcher(codes, index.value)
        },
        /**
         * The main cursor's position in seconds from the start of the recording, which is how the cursor keeps it, or
         * the start of the view when there is no cursor.
         */
        mainCursorTime (): number {
            return this.cursors?.mainCursorPos ?? this.RESOURCE.viewStart
        },
        /**
         * Announce the events under the main cursor that the settings name, so a view beside the recording can follow
         * them as the cursor moves.
         * @param position - The main cursor's position, in seconds from the start of the recording.
         */
        handleMainCursorPosition (position: number) {
            this.cursorEvents.announce(this.RESOURCE, position, this.cursorEventMatcher())
        },
        /** Announce the events under the main cursor again, after the recording's events changed. */
        refreshCursorEvents () {
            this.cursorEvents.refresh(this.cursorEventMatcher())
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
         * Publish the currently focused epoch on the interface event bus. Out-of-viewer consumers
         * (e.g. a project panel that labels epochs) rely on this because the epoch index cannot be
         * reconstructed from the view start. Emits a null epoch when the view is not in centered
         * (semi-epoch) display.
         */
        emitFocusedEpoch () {
            const bus = window.__EPICURRENTS__.EVENT_BUS
            if (!bus) {
                return
            }
            const range = this.epochFocusRange
            const detail = range
                ? {
                    resourceId: this.RESOURCE.id,
                    epochNumber: this.focusedEpoch,
                    epochStart: range[0],
                    epochLength: range[1] - range[0],
                }
                : {
                    resourceId: this.RESOURCE.id,
                    epochNumber: null,
                    epochStart: null,
                    epochLength: null,
                }
            bus.dispatchScopedEvent(InterfaceEvents.EPOCH_CHANGED, EventScopes.INTERFACE, 'after', detail)
        },
        /** Step the focused epoch in response to an interface-scoped step-epoch command. */
        handleStepEpoch (e: Event) {
            const direction = (e as CustomEvent).detail?.direction
            if (direction === 'backward') {
                this.goBackward()
            } else {
                this.goForward()
            }
        },
        /**
         * Activate the montage the user has chosen as their default, or the recording's own
         * channels when that montage is not among this resource's.
         *
         * The single place an initial montage is chosen. Both the montage-setup and the
         * initial-data paths route through here, because an active montage is chosen once and the
         * choice is never revisited — two places choosing independently means whichever runs first
         * wins, and the loser is silently discarded. A resource that already has an active montage
         * has made that choice and is left alone.
         *
         * Declines while the montage list is still being built. The montages a deployment adds
         * through `extraMontages` are the last to arrive, so resolving against a partial list can
         * never select one of them — and because the choice is permanent, an early resolution does
         * not merely mis-select once, it locks the user's default out for the whole session. The
         * check lives here rather than at the call sites because both of them run while the list is
         * still growing.
         */
        activateDefaultMontage () {
            if (
                this.extraMontagesPending
                || !this.montageSetupDone
                || this.RESOURCE.activeMontage
                || !this.RESOURCE.montages.length
            ) {
                return
            }
            // A recording whose setup has a presentation of its own may open on another montage than the setting's.
            // A shipped montage is named `<setup>:<name>` and matched by its name; one of the user's is matched whole.
            const presented = presentedMontage(this.SETTINGS, this.RESOURCE.setup?.name)
            const defRgx = new RegExp(`:${presented}$`)
            const userDefault = this.RESOURCE.montages.find(m => m.name === presented)
                             || this.RESOURCE.montages.find(m => m.name.match(defRgx))
            if (!userDefault && presented.startsWith('user:')) {
                Log.warn(`The default montage is not available on this recording; the first montage is shown.`, this.$options.name!)
            }
            this.RESOURCE.setActiveMontage(userDefault ? userDefault.name : 0)
        },
        /**
         * Perform appropriate operations when the active montage changes.
         */
        activeMontageChanged () {
            this.hideAllOverlayElements()
            // The survey's rows follow the montage's channels; a cascade montage does not take a survey.
            if (this.RESOURCE.activeMontage?.isCascade && (this.activeCursorTool === 'survey' || this.surveyPage)) {
                this.surveyPage = false
                this.clearSurvey()
                if (this.activeCursorTool === 'survey') {
                    this.$store.dispatch('eeg.set-cursor-tool', null)
                }
            } else {
                this.measureSurvey()
            }
            // Bump the reactive trigger that `cascadeMontage` reads, so the computed (and the
            // `v-if`-gated cascade overlays) re-evaluate against the new active montage. Without
            // this the cached value sticks across the switch and overlays from the previous
            // cascade keep rendering.
            this.activeMontageVersion++
            // The new montage may override timebaseUnit / pageLength (e.g. EegCascadeMontage forces
            // sec/page with a montage-specific page length). Recompute so the layout reflects the
            // effective values; falls back to the recording defaults when the montage doesn't
            // override.
            this.timebaseChanged()
        },
        /**
         * Annotate `targets` with the annotate tool: copy the annotation being stamped there, or add an event of the
         * default class at each and open the editor on them.
         * @param targets - Where the annotation goes.
         */
        annotateAt (targets: CopyTarget[]) {
            if (!targets.length) {
                return
            }
            if (this.RESOURCE.annotationsLocked) {
                Log.warn(
                    ['Annotations are locked.', 'No events or labels can be added to the recording.'],
                    this.$options.name!,
                    { announce: this.RESOURCE.annotationsHold ?? true }
                )
                return
            }
            if (this.stamping) {
                this.copyAnnotation(this.stamping, targets)
            } else {
                this.createEvents({ targets })
            }
        },
        /**
         * Handle a click on the plot with the annotate tool. Returns whether the tool took it, which it does with
         * either button. A click that closed an overlay does nothing more, so closing the editor never adds an event.
         * The other button turns the tool off, or with Ctrl held cancels the selections being collected.
         *
         * A click annotates the clicked channel, or the recording between channels or with Shift held. With Ctrl held
         * it collects instead: the first click marks an instant, and each one after it adds the clicked channel to
         * the selections, which are annotated together once Ctrl is released.
         * @param event - The plot's pointer-up or double-click event.
         */
        annotateClick (event: CustomEvent) {
            const { detail } = event
            if (this.activeCursorTool !== 'annotate' || detail.pointerType === 'touch') {
                return false
            }
            if (this.closingPress) {
                return true
            }
            if (detail.pointerButton === 2) {
                if (this.ctrlHeld) {
                    this.removeAllDragElements()
                    this.cursors?.enable()
                } else {
                    this.$store.dispatch('eeg.set-cursor-tool', null)
                }
                return true
            }
            if (detail.pointerButton !== 0) {
                return false
            }
            if (this.ctrlHeld) {
                if (this.plotSelections.length) {
                    this.handlePlotPointerup(event)
                } else {
                    this.createSignalSelection(detail.position, detail.position, detail.channelProps)
                }
                return true
            }
            this.annotateAt([this.annotateTarget(detail)])
            return true
        },
        /**
         * Annotate the selections collected with the annotate tool, each span once over all its channels, and clear
         * them.
         */
        annotateSelections () {
            if (this.activeCursorTool !== 'annotate' || !this.plotSelections.length) {
                return
            }
            const targets = this.selectionTargets()
            this.plotSelections.splice(0)
            this.annotateAt(targets)
        },
        /**
         * Where a click annotates: an instant on the clicked channel, or a global one without a channel.
         * @param detail - The plot pointer event's detail.
         */
        annotateTarget (detail: { channelProps: ChannelPositionProperties | null, position: number }): CopyTarget {
            const channel = detail.channelProps ? this.RESOURCE.visibleChannels[detail.channelProps.index] : null
            return {
                channels: eventChannelNames(this.RESOURCE.recordMontage, channel),
                range: [detail.position, detail.position],
            }
        },
        /**
         * Add a `handler` method for when the pointer leaves the given `element`.
         * @param handler - method to execute in the event of pointer leaving the element
         */
        /**
         * Give the other events of `copy`'s finding group its class and finding, each keeping its own location as a
         * copy does. Events locked against editing are left as they are.
         * @param copy - The class and codes saved.
         * @param edited - The ids of the events saved, which already carry them.
         */
        async applyToFindingGroup (copy: AnnotationCopy, edited: string[]) {
            const finding = copy.codes[HED_STANDARD]
            const group = finding === undefined ? null : findingGroupOf(finding)
            if (typeof finding !== 'string' || group === null) {
                return
            }
            const members = this.RESOURCE.events.filter(event => !edited.includes(event.id) && !event.locked
                && findingGroupOf(codesOf(event)[HED_STANDARD] ?? '') === group)
            if (!members.length) {
                return
            }
            let index, policy
            try {
                [index, policy] = await Promise.all([loadHedScoreIndex(), findingPolicy(runtime.hedScore.policy)])
            } catch (error) {
                Log.error(
                    ['Could not load the finding vocabulary.', 'The other events of the group were not changed.'],
                    this.$options.name!
                )
                return
            }
            for (const event of members) {
                const located = relocatedFindingCode(finding, this.channelSensors(event.channels ?? []), index, policy)
                event.class = copy.class as typeof event['class']
                event.codes = { ...codesOf(event), [HED_STANDARD]: located }
            }
            this.RESOURCE.dispatchPropertyChangeEvent('events', undefined, undefined, 'after', { source: 'user' })
        },
        /**
         * Return a promise that resolves when the plot is updated next time.
         */
        awaitPlotUpdate (): Promise<any> {
            return new Promise<any>((resolve) => {
                this.resolvePlotUpdate = resolve
            })
        },
        async checkVideoPosLoop () {
            /*
            const vidOffset = this.RESOURCE.videos[0].startTime
            const vidTime = this.video.currentTime + vidOffset
            if (vidTime !== this.lastVideoTime) {
                this.cursorPos = vidTime
                this.lastVideoTime = vidTime
                // Mark cursor as moved only if video is playing
                if (this.isVideoPlaying()){
                    this.cursorMoved = true
                }
                if (
                    !this.video.paused && !this.video.ended &&
                    this.cursorPos >= this.RESOURCE.viewStart + this.viewRange
                ) {
                    // First check if the video is playing and we've moved to the next page
                    this.RESOURCE.viewStart = Math.floor(this.cursorPos)
                    // Don't update cursor position here, wait for plot to update first
                    await this.awaitPlotUpdate()
                } else {
                    // Else, check if the user has navigated outside the current page
                    if (
                        this.cursorPos < this.RESOURCE.viewStart ||
                        this.cursorPos >= this.RESOURCE.viewStart + this.viewRange
                    ) {
                        this.RESOURCE.viewStart = Math.min(
                            this.RESOURCE.totalDuration,
                            Math.max(0, Math.floor(this.cursorPos - this.viewRange/2))
                        )
                    }
                }
                this.updateCursorPos()
            }
            this.nextAnimationFrame = requestAnimationFrame(this.checkVideoPosLoop)
            */
        },
        clearCursorTool () {
            this.$store.dispatch('eeg.set-cursor-tool', null)
        },
        /** Forget the context menu once it has closed itself, as it does on a click elsewhere. */
        closeContextMenu () {
            this.contextMenu = null
        },
        /** Mark the montage editor closed, however it closed. */
        closeMontageEditor () {
            this.$store.dispatch('eeg.set-montage-editor', null)
        },
        closeReportWindow () {
            console.log('Closing report window')
            // Reset channel and signal data
            this.reportWindow.open = false
        },
        /**
         * Lay out every montage's channels again after a channel layout setting changes, and redraw the traces and
         * the channel labels at their new offsets.
         */
        channelLayoutChanged () {
            for (const montage of this.RESOURCE.montages) {
                // A fresh config per montage, since setChannelLayout fills in the montage's own layout.
                montage.setChannelLayout(channelLayoutFromSettings(this.SETTINGS))
            }
            this.plot?.refreshTraces()
            this.yaxis?.resizeElements()
            this.refreshSurveyRows()
            this.channelsChanged++
        },
        /**
         * The canonical labels of the scalp electrodes among an event's channels. A channel that is no scalp electrode,
         * or whose label is not a standard one, is left out.
         * @param channels - The event's channels, by record montage index or name.
         */
        channelSensors (channels: (number | string)[]) {
            const recordChannels = this.RESOURCE.recordMontage?.channels ?? []
            const sensors = [] as string[]
            for (const reference of channels) {
                const channel = typeof reference === 'number'
                    ? recordChannels[reference]
                    : recordChannels.find(chan => chan?.name?.toLowerCase() === reference.toLowerCase())
                const label = canonicalElectrode(channel?.label ?? '')
                              ?? canonicalElectrode(String(channel?.name ?? reference))
                if (label && !sensors.includes(label)) {
                    sensors.push(label)
                }
            }
            return sensors
        },
        closeChannelMenu () {
            this.menuChannel = null
            // Disable all active channels
            const actChans = (this.RESOURCE.activeMontage?.channels || [])
                             .filter(c => c?.isActive) as MontageChannel[]
            for (const chan of actChans) {
                chan.isActive = false
            }
        },
        /**
         * Add a copy of `copy` at each of `targets`, without opening the editor. A coded finding's location follows
         * each copy's channels, so a finding repeated elsewhere says where that copy is, and the copies join the
         * finding group of the annotation copied; every other code is copied as it is.
         * @param copy - The class and codes to copy.
         * @param targets - Where the copies go.
         */
        async copyAnnotation (copy: AnnotationCopy, targets: CopyTarget[]) {
            if (!targets.length) {
                return
            }
            if (this.RESOURCE.annotationsLocked) {
                Log.warn(
                    ['Annotations are locked.', 'No events or labels can be added to the recording.'],
                    this.$options.name!,
                    { announce: this.RESOURCE.annotationsHold ?? true }
                )
                return
            }
            const finding = copy.codes[HED_STANDARD]
            let relocate = (_channels: string[]) => finding
            if (typeof finding === 'string') {
                let index, policy
                try {
                    [index, policy] = await Promise.all([loadHedScoreIndex(), findingPolicy(runtime.hedScore.policy)])
                } catch (error) {
                    // Copying the location as it is would place every copy where the first one was.
                    Log.error(['Could not load the finding vocabulary.', 'No copies were made.'], this.$options.name!)
                    return
                }
                const grouped = this.groupCopies(copy, index, policy)
                relocate = channels => relocatedFindingCode(grouped, this.channelSensors(channels), index, policy)
            }
            const created = targets.map((target, idx) => EegEvent.fromTemplate({
                annotator: '',
                background: false,
                channels: target.channels,
                class: copy.class,
                codes: finding === undefined
                       ? { ...copy.codes }
                       : { ...copy.codes, [HED_STANDARD]: relocate(target.channels) },
                duration: target.range[1] - target.range[0],
                id: `annotation_${Date.now()}_${idx}_${target.channels.join('_') || 'global'}`,
                label: '',
                priority: 1,
                start: target.range[0],
                text: '',
                value: null,
            } as AnnotationEventTemplate))
            this.addUserEvents(...created)
            this.addUndoAction('add-annotations', true, ...created)
        },
        /**
         * Copy `copy` to the current selections, one copy per span, and clear them.
         * @param copy - The class and codes to copy.
         */
        copyToSelections (copy: AnnotationCopy) {
            const targets = this.selectionTargets()
            this.plotSelections.splice(0)
            return this.copyAnnotation(copy, targets)
        },
        createEvents (props?: {
            channels?: string[],
            codes?: Record<string, number | string>,
            duration?: number,
            name?: string,
            skipEditor?: boolean,
            start?: number,
            /** Where to create the events, one at each, in place of the selections. */
            targets?: CopyTarget[],
            text?: string,
        }) {
            // Checked here as well as by the callers that pick targets first, since the sidebar and the context menu
            // reach this directly and can be open from before the annotations were locked.
            if (this.RESOURCE.annotationsLocked) {
                Log.warn(
                    ['Annotations are locked.', 'No events or labels can be added to the recording.'],
                    this.$options.name!,
                    { announce: this.RESOURCE.annotationsHold ?? true }
                )
                return
            }
            if (!this.RESOURCE.activeMontage) {
                Log.debug(`Cannot create annotations for raw input signals.`, this.$options.name!)
                return
            }
            const eventClass = !props?.codes
                               ? this.SETTINGS.annotations.classes.default
                               // The annotation name must match the event name.
                               : Object.entries(this.SETTINGS.annotations.classes)
                                       .filter(([k, t]) => k !== 'default' && t.name === props?.name)?.[0]?.[1]
            if (!eventClass) {
                Log.warn(`No annotation class matches the provided name.`, this.$options.name!)
                return
            }
            const undoEvents = [] as BiosignalAnnotationEvent[]
            if (props?.targets || this.plotSelections.length) {
                const targets = props?.targets ?? this.selectionTargets()
                if (!props?.targets) {
                    this.plotSelections.splice(0)
                }
                for (const [idx, target] of targets.entries()) {
                    const newEvent = EegEvent.fromTemplate({
                        annotator: '',
                        background: false,
                        channels: target.channels,
                        class: eventClass.name,
                        codes: eventClass.codes || [],
                        duration: target.range[1] - target.range[0],
                        id: `annotation_${Date.now()}_${idx}_${target.channels.join('_') || 'global'}`,
                        label: props?.text || '',
                        priority: 1,
                        start: target.range[0],
                        text: '',
                        value: null,
                    } as AnnotationEventTemplate)
                    this.addUserEvents(newEvent)
                    undoEvents.push(newEvent)
                    if (!props?.skipEditor) {
                        this.editingEvents.push(newEvent)
                    }
                }
            } else if (props?.channels?.length) {
                for (const chan of props.channels) {
                    const newEvent = EegEvent.fromTemplate({
                        annotator: 'Unknown',
                        background: false,
                        channels: this.RESOURCE.visibleChannels.filter(
                                     c => c.name === chan
                                   ).flatMap(c => eventChannelNames(this.RESOURCE.recordMontage, c)),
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
                const newEvent = EegEvent.fromTemplate({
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
         * The finding an annotation's codes carry, as the HED string the finding picker shows, empty when none.
         * @param codes - The codes being edited.
         */
        findingCode (codes: Record<string, number | string>) {
            const code = codes[HED_STANDARD]
            return code === undefined ? '' : String(code)
        },
        /**
         * The latest frequency measured within an annotation's span, which a picked finding takes as its frequency.
         * @param annotation - The annotation being edited.
         */
        findingFrequency (annotation: BiosignalAnnotationEvent) {
            return frequencyMeasurementWithin(annotation.start, annotation.start + annotation.duration)
        },
        /**
         * How many events besides those being edited are in the finding group of the codes being edited.
         * @param codes - The codes being edited.
         */
        findingGroupMembers (codes: Record<string, number | string>) {
            const group = findingGroupOf(codes[HED_STANDARD] ?? '')
            if (group === null) {
                return 0
            }
            const edited = new Set(this.editingEvents.map(event => event.id))
            return this.RESOURCE.events.filter(event => !edited.has(event.id)
                && findingGroupOf(codesOf(event)[HED_STANDARD] ?? '') === group).length
        },
        /**
         * The canonical labels of the electrodes an annotation is drawn on, which a picked finding takes as its
         * location.
         * @param annotation - The annotation being edited.
         */
        findingSensors (annotation: BiosignalAnnotationEvent) {
            return this.channelSensors(annotation.channels ?? [])
        },
        getHighlightProperties (channel: BiosignalChannel, range: number[]) {
            const overlayW = this.overlay.getOffsetWidth()
            const startX = (Math.max(range[0] - this.RESOURCE.viewStart, 0)/this.viewRange)*overlayW
            const endX = (Math.min(range[1] - this.RESOURCE.viewStart, this.viewRange)/this.viewRange)*overlayW
            const top = `${100*(1 - channel.offset.top)}%`
            const bottom = `${100*channel.offset.bottom}%`
            const left = `${startX}px`
            const right = `${overlayW - endX}px`
            return `top: ${top}; bottom: ${bottom}; left: ${left}; right: ${right}`
        },
        /**
         * The finding the copies of `copy` are made with: its finding in its finding group. A finding in none starts a
         * new group, which the annotations copied join as well, and `copy` keeps it so every later copy joins it too.
         * A finding that cannot carry a group, or a recording with every group number in use, is copied without one.
         * Read from `copy` when called rather than before, so copies made while the vocabulary loads join one group.
         * @param copy - The class and codes copied, changed in place to the grouped finding.
         * @param index - The loaded term index.
         * @param policy - The host's policy, or `null` with no host.
         */
        groupCopies (copy: AnnotationCopy, index: HedScoreTermIndex, policy: HedScorePolicy | null) {
            const finding = String(copy.codes[HED_STANDARD])
            if (findingGroupOf(finding) !== null) {
                return finding
            }
            const group = nextFindingGroup(
                // Over every annotation set, so a new group is not taken for one of another annotator.
                this.RESOURCE.annotationSets.flatMap(set => set.events)
                    .map(event => codesOf(event)[HED_STANDARD]).filter(value => value !== undefined)
            )
            const grouped = group === null ? null : groupedFindingCode(finding, group, index, policy)
            if (grouped === null) {
                if (group === null) {
                    Log.warn('Every finding group number of the recording is in use.', this.$options.name!)
                }
                return finding
            }
            copy.codes = { ...copy.codes, [HED_STANDARD]: grouped }
            const sources = this.RESOURCE.events.filter(event => copy.sources?.includes(event.id) && !event.locked
                && codesOf(event)[HED_STANDARD] === finding)
            for (const event of sources) {
                event.codes = { ...codesOf(event), [HED_STANDARD]: grouped }
            }
            if (sources.length) {
                this.RESOURCE.dispatchPropertyChangeEvent('events', undefined, undefined, 'after', { source: 'user' })
            }
            return grouped
        },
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
                case ('delete-annotation'): {
                    const target = this.RESOURCE.events.find(event => event.id === props.value)
                    if (target && !target.locked && !this.RESOURCE.annotationsLocked) {
                        this.removeUserEvents(target)
                    }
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
         * End a drag, and annotate the span it selected when the annotate tool is active and Ctrl is not collecting
         * selections.
         * @param event - The plot's drag-end event.
         */
        handleDragEndOrAnnotate (event: CustomEvent) {
            if (this.surveyDrag) {
                const range = this.survey.range
                this.endSurveyDrag(!!range && range[1] - range[0] >= MIN_SURVEY_LENGTH)
                return
            }
            this.handlePlotPointerDragEnd(event)
            if (event.detail.pointerButton === 0 && !this.ctrlHeld) {
                this.annotateSelections()
            }
        },
        /**
         * Cancel a drag, putting back the survey range a drag with the survey tool replaced.
         */
        handleDragCancelOrSurvey () {
            if (this.surveyDrag) {
                this.endSurveyDrag(false)
                return
            }
            this.handlePlotPointerDragCancel()
        },
        /**
         * End drawing a survey range: keep the range drawn and measure it at once, or put back the range it replaced.
         * @param keep - Whether the range drawn is kept.
         */
        endSurveyDrag (keep: boolean) {
            const replaces = this.surveyDrag?.replaces ?? null
            this.surveyDrag = null
            this.cursors?.enable()
            if (keep) {
                this.measureSurvey()
            } else if (replaces) {
                this.setSurveyRange(replaces[0], replaces[1])
            } else {
                this.clearSurvey()
            }
        },
        /**
         * Follow a drag on the plot. With the survey tool, a drag with the main button draws a new survey range in
         * place of the one there is, measured as it is drawn.
         * @param event - The plot's drag event.
         */
        handleDragOrSurvey (event: CustomEvent) {
            const { detail } = event
            if (this.activeCursorTool !== 'survey' || (!this.surveyDrag && detail.pointerButton !== 0)) {
                this.handlePlotPointerDrag(event)
                return
            }
            if (!this.surveyDrag) {
                const replaces = this.survey.range ? [...this.survey.range] as [number, number] : null
                this.surveyDrag = { replaces }
                this.cursors?.disable()
            }
            this.setSurveyRange(detail.startPos, detail.position, 'dragging')
        },
        /**
         * Move the survey range where a drag of the range or of one of its edges puts it.
         * @param start - Start of the range in recording seconds.
         * @param end - End of the range in recording seconds.
         * @param done - Whether the drag ended, when the range is measured at once rather than after a pause.
         */
        handleSurveyRangeDrag (start: number, end: number, done: boolean) {
            this.setSurveyRange(start, end, done ? 'now' : 'dragging')
        },
        /**
         * Annotate at a second quick click, which the plot reports as a double click, or handle it as usual without the
         * annotate tool, so a run of close discharges is stamped at the pace it is clicked.
         * @param event - The plot's double-click event.
         */
        handleDoubleClickOrAnnotate (event: CustomEvent) {
            if (!this.annotateClick(event)) {
                this.handlePlotDoubleClick(event)
            }
        },
        /**
         * Annotate at a click, or handle it as usual without the annotate tool.
         * @param event - The plot's pointer-up event.
         */
        handlePointerupOrAnnotate (event: CustomEvent) {
            if (!this.annotateClick(event)) {
                this.handlePlotPointerup(event)
            }
        },
        /**
         * Handle keyup events with the viewer visible.
         */
        async handleKeyup (event: KeyboardEvent) {
            if (event.key === 'Control') {
                // Releasing Ctrl annotates the selections it collected, unless a drag still adds to them.
                this.ctrlHeld = false
                if (!this.dragAction) {
                    this.annotateSelections()
                }
                return
            }
            if (event.target && (event.target as HTMLElement).tagName.match(/input|textarea/i)) {
                // Don't handle hotkeys if the user is typing in an input or textarea element.
                return
            }
            if (event.key === 'Escape') {
                // These are handled on key down.
            } else {
                const quickCode = event.code.match(/Digit(\d)/)
                if (quickCode) {
                    // Execute a quick code action depending on the active hotkey.
                    if (this.hotkeyEvents.annotation) {
                        if (this.RESOURCE.annotationsLocked) {
                            Log.warn(
                                [
                                    'Annotations are locked.',
                                    'No events or labels can be added to the recording.'
                                ],
                                this.$options.name!,
                                { announce: this.RESOURCE.annotationsHold ?? true }
                            )
                            this.hotkeyEvents.annotation = false
                            return
                        }
                        for (const classProps of Object.values(this.SETTINGS.annotations.classes)) {
                            const code = parseInt(quickCode[1])
                            if (classProps.quickCode === code) {
                                const eventProps = { ...classProps } as typeof classProps & { start?: number }
                                if (!this.plotSelections.length) {
                                    // If no segments are selected, create the event at cursor position.
                                    eventProps.start = this.mainCursorTime()
                                }
                                this.createEvents(eventProps)
                                this.hotkeyEvents.annotation = false
                                return
                            }
                        }
                    // In centered semi-epoch review the number keys label epochs (handled by the
                    // consuming panel), so montage-switch hotkeys on the same keys are suppressed.
                    } else if (this.inCenteredEpochReview) {
                        this.hotkeyEvents.montage1 = false
                        this.hotkeyEvents.montage2 = false
                        this.hotkeyEvents.montage3 = false
                        this.hotkeyEvents.montage4 = false
                        this.hotkeyEvents.montageRotate = false
                        for (let slot = 1; slot <= 9; slot++) {
                            this.hotkeyEvents[`userMontage${slot}`] = false
                        }
                    } else if (this.selectPinnedMontage(event)) {
                        // Shift and a number select one of the user's pinned montages.
                    } else if (this.isHotkeyMatch('montageRotate', event)) {
                        this.rotateMontage()
                        this.hotkeyEvents.montageRotate = false
                    // If no modifying hotkey is active, treat this as a default montage selection.
                    } else if (this.isHotkeyMatch('montage1', event)) {
                        this.$store.dispatch('eeg.set-active-montage', this.RESOURCE.montages[0].name)
                        this.hotkeyEvents.montage1 = false
                    } else if (this.isHotkeyMatch('montage2', event)) {
                        this.$store.dispatch('eeg.set-active-montage', this.RESOURCE.montages[1].name)
                        this.hotkeyEvents.montage2 = false
                    } else if (this.isHotkeyMatch('montage3', event)) {
                        this.$store.dispatch('eeg.set-active-montage', this.RESOURCE.montages[2].name)
                        this.hotkeyEvents.montage3 = false
                    } else if (this.isHotkeyMatch('montage4', event)) {
                        this.$store.dispatch('eeg.set-active-montage', this.RESOURCE.montages[3].name)
                        this.hotkeyEvents.montage4 = false
                    }
                } else if (this.isHotkeyMatch('report', event)) {
                    this.toggleReport()
                    this.hotkeyEvents.annotation = false
                } else if (this.isHotkeyMatch('repeat', event)) {
                    // Copy the annotation last saved to what is selected, or to the cursor with nothing selected.
                    if (this.lastAnnotation) {
                        if (this.plotSelections.length) {
                            this.copyToSelections(this.lastAnnotation)
                        } else {
                            const time = this.mainCursorTime()
                            this.copyAnnotation(this.lastAnnotation, [{ channels: [], range: [time, time] }])
                        }
                    }
                    this.hotkeyEvents.repeat = false
                } else if (this.isHotkeyMatch('annotation', event)) {
                    // Alone, the key annotates what is selected with the default class, and toggles the sidebar when
                    // nothing is; a number pressed with it picks the class instead (above).
                    if (!this.plotSelections.length) {
                        this.toggleSidebar('annotations')
                    } else if (this.RESOURCE.annotationsLocked) {
                        Log.warn(
                            [
                                'Annotations are locked.',
                                'No events or labels can be added to the recording.'
                            ],
                            this.$options.name!,
                            { announce: this.RESOURCE.annotationsHold ?? true }
                        )
                    } else {
                        this.createEvents()
                    }
                    this.hotkeyEvents.annotation = false
                } else if (this.isHotkeyMatch('examine', event)) {
                    this.analysisWindow.nr++
                    this.analysisWindow.tab = 'examine'
                    if (!this.analysisWindow.open) {
                        await this.openAnalysisWindow()
                    }
                    this.hotkeyEvents.examine = false
                } else if (this.isHotkeyMatch('fft', event)) {
                    this.analysisWindow.nr++
                    this.analysisWindow.tab = 'fft'
                    if (!this.analysisWindow.open) {
                        await this.openAnalysisWindow()
                    }
                    this.hotkeyEvents.fft = false
                } else if (this.isHotkeyMatch('inspect', event)) {
                    this.toggleCursorTool('inspect')
                    this.hotkeyEvents.inspect = false
                } else if (this.isHotkeyMatch('survey', event)) {
                    this.toggleCursorTool('survey')
                    this.hotkeyEvents.survey = false
                } else if (this.isHotkeyMatch('notch', event) && this.SETTINGS.notchDefaultFrequency) {
                    if (this.RESOURCE.filters.notch) {
                        // If notch filter is active, disable.
                        this.$store.dispatch('eeg.set-notch-filter', 0)
                    } else {
                        // Enable notch filter with default frequency.
                        this.$store.dispatch('eeg.set-notch-filter', this.SETTINGS.notchDefaultFrequency)
                    }
                    this.hotkeyEvents.notch = false
                } else if (this.isHotkeyMatch('topogram', event)) {
                    this.analysisWindow.nr++
                    this.analysisWindow.tab = 'topo'
                    if (!this.analysisWindow.open) {
                        if (!(await this.loadSelectionSignals())) {
                            Log.error(`Could not load signal data to trace selections.`, this.$options.name as string)
                        } else {
                            this.analysisWindow.open = true
                        }
                    }
                    this.hotkeyEvents.topogram = false
                }
            }
            if (this.modKey === event.key) {
                this.modKey = null
            }
        },
        /**
         * Note whether a press on the plot closes an overlay, the editor, a context menu or the analysis window,
         * before the plot's handler closes them.
         * @param event - The plot's pointer-down event.
         */
        handlePointerdownOrAnnotate (event: CustomEvent) {
            this.closingPress = this.editingEvents.length > 0 || this.contextMenu !== null || this.analysisWindow.open
            this.handlePlotPointerdown(event)
        },
        /**
         * Note Ctrl going down, which makes the annotate tool collect selections until it is released.
         * @param event - The keydown event.
         */
        handleCtrlDown (event: KeyboardEvent) {
            if (event.key === 'Control') {
                this.ctrlHeld = true
            }
        },
        /**
         * Hide all elements overlaying the plot, including windows.
         */
        hideAllOverlayElements () {
            this.analysisWindow.open = false
            if (this.menuChannel && this.isOnlyMenuChannelActive) {
                this.menuChannel.isActive = false
            }
            this.menuChannel = null
            this.contextMenu = null
            this.hideAllDragElements()
        },
        hideSideDrawer () {
            this.$store.dispatch('eeg.set-open-sidebar', null)
        },
        /**
         * Does the keyboard event match the specified hotkey settings.
         * @param hotkey - Name of the hotkey settings.
         * @param event - Keyboard event to check.
         */
        isHotkeyMatch (hotkey: string, event: KeyboardEvent) {
            const hotkeySettings = this.SETTINGS.hotkeys[hotkey as keyof typeof this.SETTINGS.hotkeys]
            if (!hotkeySettings) {
                return false
            }
            if (!this.hotkeyEvents[hotkey as keyof typeof this.hotkeyEvents]) {
                return false
            }
            if (this.$store.state.INTERFACE.app.reservedKeys.includes(event.code)) {
                return false
            }
            if (hotkeySettings.control && !event.ctrlKey) {
                return false
            }
            if (hotkeySettings.shift && !event.shiftKey) {
                return false
            }
            if (
                (hotkeySettings.modKey === false && this.modKey) ||
                (hotkeySettings.modKey && hotkeySettings.modKey !== this.modKey)
            ) {
                return false
            }
            if (hotkeySettings.code !== event.code) {
                return false
            }
            return true
        },
        isVideoPlaying () {
            return this.video && !this.video.paused && !this.video.ended
        },
        async montagesChanged () {
            if (!this.montageSetupDone) {
                // Get number of montages in setups that are included in defaultSetups to load.
                const nDefaultMontages = Object.entries(this.SETTINGS.defaultMontages || {})
                                               .filter(([key, _value]) => this.SETTINGS.defaultSetups?.includes(key))
                                               .map(([_key, value]) => value)
                                               .flat().length || 0
                // A recording that reports its own readiness is asked, because which montages it makes is its own
                // decision: a polysomnography replaces the EEG defaults with one montage of its own, and counting
                // against the settings would wait for montages that never come. The count serves a resource without
                // the flag.
                const montagesPending = typeof this.RESOURCE.montagesReady === 'boolean'
                                        ? !this.RESOURCE.montagesReady
                                        : !this.SETTINGS.skipDefaultSetups
                                          && this.RESOURCE.montages.length < nDefaultMontages
                if (montagesPending) {
                    this.setupMessage = this.$t('Setting up montages.')
                } else {
                    this.montageSetupDone = true
                    // The resource starts by setting up montages, but may in fact finish loading the first
                    // batch of signal data before the montage setup is complete.
                    this.setupMessage = this.dataSetupDone
                                      ? ''
                                      : this.$t('Loading signal data.')
                }
                // Add the host's extra montages before the two passes below, and await them.
                // This body runs once — every later call returns at the `montageSetupDone` guard
                // — so a montage that arrives after the layout pass never gets `setChannelLayout`
                // and renders every trace on one baseline, and a montage that arrives after the
                // default-montage resolution can never *be* the default, because the fallback has
                // already set an active montage by then. Cascade montages work around the first
                // half of that themselves (see GenericBiosignalCascadeMontage); the montages a
                // deployment injects through `extraMontages` had no such escape.
                if (this.montageSetupDone) {
                    // Held across the whole loop, not just each add: every `await` below yields to
                    // anything else that might activate a montage, and until the last extra is in
                    // place the list is not the one the user's default is chosen from.
                    this.extraMontagesPending = true
                    try {
                        for (const [setup, montages] of Object.entries(this.SETTINGS.extraMontages)) {
                            for (const montage of montages) {
                                Log.debug(
                                    `Adding extra montage '${montage.name}' to setup '${setup}''`,
                                    this.$options.name!
                                )
                                await this.RESOURCE.addMontage(
                                    `${setup}:${montage.name}`, montage.label, setup, montage
                                )
                            }
                        }
                        // The user's own montages come last, and before the default is chosen, since the default
                        // may be one of them.
                        await syncUserMontages(this.RESOURCE, () => channelLayoutFromSettings(this.SETTINGS))
                    } finally {
                        this.extraMontagesPending = false
                    }
                }
                // Apply viewer settings to all recording montages.
                for (const montage of this.RESOURCE.montages) {
                    montage.setChannelLayout(channelLayoutFromSettings(this.SETTINGS))
                }
                // Activate the user's default montage now that the list it is chosen from is whole.
                this.activateDefaultMontage()
                if (this.montageSetupDone) {
                    // Resolve cascade montage entries against the now-populated setups list and
                    // register one cascade montage per entry whose source candidate matches. The
                    // recording exposes addCascadeMontagesFromEntries as a Promise-returning helper;
                    // we don't await here, and it deliberately stays after the layout pass: a
                    // cascade stacks N rows of one channel and computes its own equidistant
                    // offsets, which the configured group layout would overwrite. The settings
                    // shape is keyed by setup name (mirroring extraMontages), so check
                    // Object.keys().length, not Array.length.
                    const cascadeEntries = this.SETTINGS.cascadeMontages
                    if (
                        cascadeEntries && Object.keys(cascadeEntries).length
                        && this.RESOURCE.addCascadeMontagesFromEntries
                    ) {
                        this.RESOURCE.addCascadeMontagesFromEntries(cascadeEntries)
                    }
                }
            }
        },
        /**
         * Forget Ctrl when the window loses focus, which keeps its release from arriving. What it collected stays
         * selected.
         */
        releaseCtrl () {
            this.ctrlHeld = false
        },
        /**
         * The finding groups of the recording, which the picker offers to `annotation` to join; it is not counted
         * among their events.
         * @param annotation - The annotation being edited.
         */
        recordingFindingGroups (annotation: BiosignalAnnotationEvent) {
            return recordedFindingGroups(
                this.RESOURCE.events.map(event => ({
                    code: codesOf(event)[HED_STANDARD],
                    id: event.id,
                    start: event.start,
                })),
                annotation.id,
            )
        },
        removeAllHighlights () {
            this.onnxHighlights.splice(0)
        },
        removeAllOverlayElements (keepActiveDrag = false) {
            this.analysisWindow.open = false
            this.contextMenu = null
            this.removeAllDragElements(keepActiveDrag)
            this.removeAllHighlights()
        },
        /** Switch to the montage that was active before the current one, if the recording still has it. */
        rotateMontage () {
            const previous = getPreviousMontage(this.RESOURCE)
            if (previous !== undefined) {
                this.$store.dispatch('eeg.set-active-montage', previous)
            }
        },
        /**
         * Save the editor's changes, keep them as the annotation the repeat key copies, and start stamping copies or
         * apply the finding to the rest of its group when the reader asked for it.
         * @param props - The editor's values, and what to do after saving.
         */
        saveAnnotation (props: AnnotationCopy & { applyToGroup?: boolean, label: string, stamp?: boolean }) {
            const sources = this.editingEvents.map(event => event.id)
            this.saveEventEdits(props)
            this.lastAnnotation = { class: props.class, codes: { ...props.codes }, sources }
            this.stamping = props.stamp ? this.lastAnnotation : null
            if (props.stamp) {
                // Copies are stamped with the annotate tool.
                this.$store.dispatch('eeg.set-cursor-tool', 'annotate')
            }
            if (props.applyToGroup) {
                this.applyToFindingGroup(props, sources)
            }
        },
        selectDrawerTab (value: string) {
            this.sidebarTab = value
        },
        /**
         * Select the pinned montage whose slot hotkey the event released, if it did.
         * @param event - The keyup event.
         * @returns True if the event was a slot hotkey, whether or not the slot holds a montage.
         */
        selectPinnedMontage (event: KeyboardEvent) {
            for (let slot = 1; slot <= 9; slot++) {
                const hotkey = `userMontage${slot}`
                if (this.isHotkeyMatch(hotkey, event)) {
                    this.hotkeyEvents[hotkey] = false
                    const montage = pinnedMontageSlots(this.RESOURCE)[slot - 1]
                    if (montage) {
                        this.$store.dispatch('eeg.set-active-montage', montage.name)
                    }
                    return true
                }
            }
            return false
        },
        /** Where the selections go as annotations: one per span, over the channels of every selection with it. */
        selectionTargets (): CopyTarget[] {
            return groupSelectionsBySpan(this.plotSelections).map(group => ({
                channels: [...new Set(group.selections.flatMap(
                    sel => eventChannelNames(this.RESOURCE.recordMontage, sel.channel)
                ))],
                range: group.range,
            }))
        },
        /**
         * Store the finding the picker emitted under the HED standard, or remove it.
         * @param setCode - The annotation editor's code setter.
         * @param code - The HED string, or `null` to remove the finding.
         */
        setFindingCode (setCode: (standard: string, value: string | null) => void, code: string | null) {
            setCode(HED_STANDARD, code)
        },
        signalCacheChanged () {
            if (this.RESOURCE.signalCacheStatus[1] > 0) {
                // Activate a montage if the recording has been waiting for initial data to load.
                // Data commonly arrives while montages are still being added, so this declines
                // whenever the list is incomplete; the montage-setup path activates once it is,
                // and nothing is left unactivated by that.
                if (!this.dataSetupDone) {
                    this.activateDefaultMontage()
                }
                this.dataSetupDone = true
                // The overlay stays up until the montages are in place as well, so its message does too.
                this.setupMessage = this.montageSetupDone ? '' : this.$t('Setting up montages.')
            }
        },
        handleInterfaceSettingChange (e: Event) {
            const detail = (e as CustomEvent).detail
            const field = detail?.property as string
            const value = detail?.newValue
            if (field === 'eeg.epochMode.enabled' || field === 'eeg.epochMode.epochLength') {
                this.checkEpochMode()
                if (value) {
                    // Epoch mode was enabled or the epoch length was set above zero.
                    this.applyEpochView()
                }
                this.$nextTick(() => {
                    this.timebaseChanged()
                })
            } else if (field === 'eeg.epochMode.onlyFullEpochs' && value) {
                // Make sure we're not outside the epoch range if full epochs are required.
                this.applyEpochView()
            } else if (field === 'eeg.epochMode.display' || field === 'eeg.epochMode.contextEpochs') {
                // Keep the focused epoch; re-centre the view for the new context and resize
                // the page (secPerPage) to match.
                if (this.isInEpochMode) {
                    this.applyEpochView()
                }
                this.$nextTick(() => {
                    this.timebaseChanged()
                })
            } else if (isChannelLayoutSetting(field, this.SCOPE)) {
                this.channelLayoutChanged()
            }
        },
        timebaseChanged () {
            // RESOURCE.timebase and RESOURCE.timebaseUnit are routing-aware getters — they
            // surface the active montage's override values when `applyToMontage` is true
            // (e.g. cascade montages forcing sec/page with a row-sized page length). No
            // manual consult is needed here.
            if (this.isInEpochMode || this.RESOURCE.timebaseUnit === 'secPerPage') {
                this.cmPerSec = 0
                const epochMode = this.SETTINGS.epochMode
                // In centered (semi-epoch) display the page widens to fit the focused
                // epoch plus `contextEpochs` faded epochs on each side.
                const context = this.isInEpochMode && epochMode.display === 'centered'
                    ? Math.max(0, Math.round(epochMode.contextEpochs ?? 1))
                    : 0
                this.secPerPage = epochMode.epochLength
                    ? epochMode.epochLength * (1 + 2 * context)
                    : this.RESOURCE.timebase
            } else if (this.RESOURCE.timebaseUnit === 'cmPerSec') {
                this.secPerPage = 0
                this.cmPerSec = this.RESOURCE.timebase
            }
            this.calculatePxPerSecond()
        },
        toggleChannelActive (channel: MontageChannel) {
            if (!channel?.id) {
                return // Raw signals.
            }
            if (channel.isActive && channel.id === this.menuChannel?.id) {
                this.menuChannel = null
            }
            channel.isActive = !channel.isActive
            this.channelsChanged++
        },
        toggleChannelMenu (channel: MontageChannel) {
            if (!channel?.id) {
                return // Raw signals.
            }
            if (this.menuChannel?.id === channel.id) {
                this.menuChannel.isActive = false
                this.menuChannel = null
            } else {
                if (this.menuChannel && this.isOnlyMenuChannelActive) {
                    this.menuChannel.isActive = false
                }
                channel.isActive = true
                this.menuChannel = channel
            }
        },
        toggleCursorTool (tool: string | null) {
            if (this.activeCursorTool === tool) {
                this.$store.dispatch('eeg.set-cursor-tool', null)
            } else {
                this.$store.dispatch('eeg.set-cursor-tool', tool)
            }
        },
        /**
         * Toggle the trend strip and resize the bottom split-panel slot accordingly. Toggling on
         * expands the slot by `TREND_DEFAULT_HEIGHT` so the trend has room; toggling off snaps
         * the slot back to `NAVIGATOR_MIN_HEIGHT` (per user preference — simpler
         * model than remembering the dragged size).
         */
        handleNavigatorToggleControls (open: boolean) {
            this.controlsOpen = open
        },
        handleTrendToggleControls (open: boolean) {
            this.controlsOpen = open
        },
        /**
         * Follow the module's active cursor tool, restyling the plot surfaces to match. Stamping is done with the
         * annotate tool and ends with it. A survey of a range lasts as long as the survey tool, and a survey of the
         * page outlasts any tool but the survey tool, which turns it back to a range to draw.
         */
        cursorToolChanged () {
            const tool = this.getFieldValue(`${this.SCOPE}.cursor-tool`) as string | null
            if (tool === 'survey' && this.cascadeMontage) {
                // A cascade's rows are not channels, so it takes no survey.
                this.$store.dispatch('eeg.set-cursor-tool', null)
                return
            }
            const cursor = tool === 'inspect' ? 'zoom-in'
                         : tool === 'annotate' || tool === 'survey' ? 'crosshair'
                         : 'initial'
            this.overlay.style.cursor = cursor
            this.plot.$el.style.cursor = cursor
            this.activeCursorTool = tool
            if (tool !== 'annotate') {
                this.stamping = null
            }
            if (tool === 'survey' && this.surveyPage) {
                this.surveyPage = false
                this.clearSurvey()
            } else if (tool !== 'survey' && !this.surveyPage) {
                this.surveyDrag = null
                this.clearSurvey()
            }
        },
        /**
         * Measure the visible page again while the survey measures the page, at once or once the view has rested a
         * moment. What the column and the sidebar cover is not on the page.
         * @param when - When to measure the page.
         */
        measureSurveyPage (when: 'now' | 'dragging') {
            if (!this.surveyPage || !this.visibleRange) {
                return
            }
            const start = this.RESOURCE.displayViewStart
            this.setSurveyRange(start, start + this.visibleRange, when)
        },
        /** Bring the survey range into view, centred on the page where it fits. */
        showSurveyRange () {
            const range = this.survey.range
            if (!range) {
                return
            }
            const margin = Math.max(0, (this.visibleRange - (range[1] - range[0]))/2)
            this.RESOURCE.viewStart = Math.max(Math.floor(range[0] - margin), 0)
        },
        /**
         * Make the survey measure the visible page, fixing its column in place and freeing the cursor tool. A cascade
         * montage takes no survey.
         */
        startSurveyPage () {
            if (this.cascadeMontage) {
                return
            }
            this.surveyDrag = null
            this.surveyPage = true
            if (this.activeCursorTool === 'survey') {
                this.$store.dispatch('eeg.set-cursor-tool', null)
            }
            this.measureSurveyPage('now')
        },
        /** The survey settings its measures depend on, as one comparable string. */
        surveyMeasureSettings () {
            const survey = this.SETTINGS.tools.surveyRange as Partial<typeof this.SETTINGS.tools.surveyRange>
            return [survey?.amplitudeMode, survey?.minFrequency, survey?.maxFrequency].join()
        },
        /** Measure the survey again when a setting its measures depend on changed. */
        surveySettingsChanged () {
            const measuredWith = this.surveyMeasureSettings()
            if (measuredWith !== this.surveyMeasuredWith) {
                this.surveyMeasuredWith = measuredWith
                this.measureSurvey()
            }
        },
        /** Switch the survey between measuring the visible page and a range drawn with the survey tool. */
        toggleSurveyScope () {
            if (this.surveyPage) {
                // Taking up the survey tool turns the page survey into a range to draw.
                this.$store.dispatch('eeg.set-cursor-tool', 'survey')
            } else {
                this.startSurveyPage()
            }
        },
        /** Switch the survey between peak-to-peak and RMS amplitude, which is remembered as the user's setting. */
        toggleSurveyAmplitudeMode () {
            const mode = this.survey.amplitudeMode === 'rms' ? 'peak-to-peak' : 'rms'
            this.$store.dispatch('set-settings-value', {
                field: `${this.SCOPE}.tools.surveyRange.amplitudeMode`,
                value: mode,
            })
        },
        /**
         * Open the menu of an event at the pointer, closing what else is open on the plot.
         * @param event - The event.
         * @param pointer - The pointer event that asked for the menu.
         */
        openEventMenu (event: BiosignalAnnotationEvent, pointer: PointerEvent) {
            this.exitEventEditor()
            this.closeAnalysisWindow()
            const area = this.wrapper.getBoundingClientRect()
            const menu = {
                channel: null,
                position: [pointer.clientX - area.left, area.bottom - pointer.clientY],
                props: {
                    id: event.id,
                    locked: !this.RESOURCE.isAnnotationEditable(event),
                    name: eventDisplayName(event, this.SETTINGS.annotations.classes, label => this.$t(label)),
                },
                target: 'annotation',
                timestamp: event.start,
            }
            // The menu builds its items when it mounts, so one already open is closed first rather than reused.
            this.contextMenu = null
            this.$nextTick(() => {
                this.contextMenu = menu
            })
        },
        /** Follow what the module reports the montage editor open on. */
        montageEditorChanged () {
            const target = this.getFieldValue(`${this.SCOPE}.montage-editor`) as string | null
            if (target !== null && target !== this.montageEditorWindow.target) {
                this.montageEditorWindow.nr++
            }
            this.montageEditorWindow.target = target
        },
        /** Can the montage editor's window close; the editor asks about changes that are not saved first. */
        montageEditorMayClose () {
            return this.montageEditor?.mayClose() ?? true
        },
        /** Follow which sidebar the module reports as open. */
        openSidebarChanged () {
            this.sidebarOpen = this.getFieldValue(`${this.SCOPE}.open-sidebar`) as string | null
        },
        /** Follow the module's report-open flag. */
        reportOpenChanged () {
            this.reportWindow.open = this.getFieldValue(`${this.SCOPE}.report-open`) as boolean
        },
        /** Follow the module's trend-strip visibility, however it was changed. */
        trendVisibleChanged () {
            this.setTrendVisible(this.getFieldValue(`${this.SCOPE}.trend-visible`) as boolean)
        },
        setTrendVisible (visible: boolean) {
            if (this.trendVisible === visible) {
                return
            }
            this.trendVisible = visible
            // Suppress `handleNavigatorResize`'s writeback during the wa-split-panel transition.
            // Without this, wa-split-panel emits `wa-reposition` with intermediate / stale
            // offsetHeight values while it animates the divider, those values get written back
            // into `navigatorHeight`, our reactive cascade fires again, the split panel transitions
            // again, etc. — a feedback loop with ~250 ms per iteration (drawTrends iterating the
            // accumulated trend signal). 400 ms is generous for the transition to settle.
            this.suppressResizeFor(400)
            if (visible) {
                // Default to NAVIGATOR_MIN_HEIGHT + TREND_DEFAULT_HEIGHT unless the user has already dragged wider.
                if (this.navigatorHeight < NAVIGATOR_MIN_HEIGHT + TREND_DEFAULT_HEIGHT) {
                    this.navigatorHeight = NAVIGATOR_MIN_HEIGHT + TREND_DEFAULT_HEIGHT
                }
                // On-demand trend setup: when `aeeg.autoCompute` is false (the default), the
                // recording defers trend instantiation until something asks for it. Toggling
                // the strip visible IS that ask. `ensureTrendSetup` is a no-op when the
                // trend already exists for the active montage, so repeated toggles are cheap;
                // it also handles the case of caching not yet complete by queueing the request
                // for the `SIGNAL_CACHING_COMPLETE` event.
                const resource = this.RESOURCE
                const selectedTrend = (
                    this.$store.state.INTERFACE as { modules?: Map<string, { selectedTrend?: string }> }
                ).modules?.get('eeg')?.selectedTrend ?? 'aeeg'
                // A selection the registry does not know has no derivation type of its own, so it
                // resolves to the default rather than being passed through as one. `selectedTrend`
                // is a free-form runtime string and `ensureTrendSetup` takes the trend-type union,
                // so forwarding it would hand the recording a type it cannot build.
                const trendType = TREND_REGISTRY[selectedTrend]?.derivationType ?? 'amplitude'
                // If the strip was hidden while the user switched trend types, existing
                // trends are the wrong type. Remove them before building the new type.
                const existingTypes = new Set(
                    Object.values(resource.trends).map(t => t.derivation.type)
                )
                if (existingTypes.size > 0 && !existingTypes.has(trendType)) {
                    resource.removeAllTrends()
                    resource.clearTrendTypes()
                }
                resource.ensureTrendSetup(trendType)
            } else {
                this.navigatorHeight = NAVIGATOR_MIN_HEIGHT
            }
            this.$nextTick(() => this.resizeElements())
        },
        toggleReport (state?: boolean) {
            const isActive = this.$interface.store.modules.get('eeg')!.isReportOpen
            if (isActive && !state) {
                this.$store.dispatch('eeg.set-report-open', false)
            } else {
                this.$store.dispatch('eeg.set-report-open', true)
            }
        },
        toggleSidebar (sidebar: string, state?: boolean) {
            const isActive = this.$interface.store.modules.get('eeg')!.openSidebar === sidebar
            if (isActive && !state) {
                this.$store.dispatch('eeg.set-open-sidebar', null)
            } else {
                this.$store.dispatch('eeg.set-open-sidebar', sidebar)
            }
        },
        updateHighlights () {
            for (let i=0; i<this.onnxHighlights.length; i++) {
                const hl = this.onnxHighlights[i]
                if (
                    hl.start <= this.RESOURCE.viewStart + this.viewRange
                 && hl.end > this.RESOURCE.viewStart
                ) {
                    hl.visible = true
                } else {
                    hl.visible = false
                }
            }
        },
        videoEnteredPnP () {
            this.videoWrapper.style.height = '50px'
            this.videoWrapper.style.opacity = '0.1'
            this.video.style.top = '-310px'
        },
        videoLeftPnP () {
            this.videoWrapper.style.height = '360px'
            this.videoWrapper.style.opacity = 'initial'
            this.video.style.top = '0'
        },
        videoReady () {
            const vidOffset = this.RESOURCE.videos[0].startTime
            if (vidOffset <= this.cursors.mainCursorPos) {
                // We already have video available at current position
                this.video.currentTime = this.cursors.mainCursorPos - vidOffset
            } else {
                this.video.currentTime = NUMERIC_ERROR_VALUE
            }
            this.lastVideoTime = this.video.currentTime
            this.video.removeEventListener('canplay', this.videoReady)
            // Start a loop checking the video position and updating cursor to match it
            requestAnimationFrame(this.checkVideoPosLoop)
        },
        viewStartChanged (newStart: unknown, oldStart: unknown) {
            this.removeAllOverlayElements(true)
            if (this.dragAction) {
                const startDelta = (newStart as number) - (oldStart as number)
                this.dragAction.dragPos += startDelta
            }
        },
        viewStartUpdated () {
            this.displayViewVersion++
            this.measureSurveyPage('dragging')
            this.updateDragElement()
            this.updateHighlights()
            if (this.RESOURCE.videos.length) {
                // Match video time to cursor time
                const vidOffset = this.RESOURCE.videos[0].startTime
                this.video.currentTime = this.cursors.mainCursorPos - vidOffset
            }
        },
    },
    beforeMount () {
        // Add component styles to shadow root.
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
        // Set default display properties.
        if (!this.RESOURCE.sensitivity) {
            const sensitivity = presentedSensitivity(this.SETTINGS, this.RESOURCE.setup?.name)
            this.RESOURCE.sensitivity = sensitivity.default*(sensitivity.scale || 1)
        }
        if (!this.RESOURCE.timebase) {
            // A recording whose setup has a presentation of its own opens on that presentation's timebase.
            const opening = setupPresentation(this.SETTINGS, this.RESOURCE.setup?.name)?.timebase
            this.RESOURCE.timebaseUnit = opening?.unit ?? this.SETTINGS.timebaseUnit
            this.RESOURCE.timebase = opening?.value ?? this.SETTINGS.timebase[this.SETTINGS.timebaseUnit].default
        }
        if (!this.RESOURCE.filters.highpass) {
            this.RESOURCE.setHighpassFilter(this.SETTINGS.filters.highpass.default)
        }
        if (!this.RESOURCE.filters.lowpass) {
            this.RESOURCE.setLowpassFilter(this.SETTINGS.filters.lowpass.default)
        }
        if (!this.RESOURCE.filters.notch) {
            this.RESOURCE.setNotchFilter(this.SETTINGS.filters.notch.default)
        }
        // Check if we are in epoch mode and adjust view start if needed.
        this.checkEpochMode()
        if (this.isInEpochMode) {
            this.applyEpochView()
        }
        // Check timebase scale to use and calculate pixels per second.
        this.timebaseChanged()
    },
    mounted () {
        // Add property update handlers
        this.RESOURCE.onPropertyChange('activeMontage', this.activeMontageChanged, this.ID)
        this.RESOURCE.onPropertyChange('displayViewStart', this.viewStartUpdated, this.ID)
        this.RESOURCE.onPropertyChange(['annotationSets', 'events'], this.refreshCursorEvents, this.ID)
        this.RESOURCE.onPropertyChange('isActive', () => {
            if (!this.RESOURCE.isActive) {
                // Remove all event listeners before the resource becomes null.
                this.RESOURCE.removeAllEventListeners(this.ID)
                this.unsubscribeUserMontages?.()
                this.unsubscribeUserMontages = null
            }
        }, this.ID, 'before')
        // The user's montages follow the stored ones while the recording is shown; it is brought up to date again when
        // it is next shown, since montage setup runs again then.
        this.unsubscribeUserMontages = watchRecordingMontages(
            this.RESOURCE, this.ID, () => channelLayoutFromSettings(this.SETTINGS)
        )
        this.RESOURCE.onPropertyChange('montages', this.montagesChanged, this.ID)
        this.RESOURCE.onPropertyChange('montagesReady', this.montagesChanged, this.ID)
        this.RESOURCE.onPropertyChange('signalCacheStatus', this.signalCacheChanged, this.ID)
        // The handlers above only see changes made from here on, and a resource may arrive with its
        // setup already behind it: `preload` runs the same montage and caching work while nothing
        // is mounted, so a host that prepares a resource before activating it leaves both handlers
        // with nothing left to observe. Montage setup would then never run — taking the
        // `extraMontages` a deployment injects with it, since this is where they are added — and
        // the montage list would stay at whatever the defaults produced.
        //
        // Run both once against the state that is already there. Their `montageSetupDone` /
        // `dataSetupDone` guards make this a no-op for a resource that has not been prepared yet,
        // and the montage pass is awaited so the data pass cannot resolve a montage against a list
        // it is still extending.
        //
        // The host's extra setups go in first: `extraMontages` name their setup, and
        // `addMontage` resolves that name before its first await.
        for (const setup of this.SETTINGS.extraSetups) {
            this.RESOURCE.addSetup(setup)
        }
        this.montagesChanged().then(() => this.signalCacheChanged())
        this.RESOURCE.onPropertyChange('timebase', this.timebaseChanged, this.ID)
        this.RESOURCE.onPropertyChange('viewStart', this.viewStartChanged, this.ID)
        // keydown and blur are managed by useBiosignalKeyboard; register keyup here, and Ctrl's own tracking.
        window.addEventListener('keyup', this.handleKeyup, false)
        window.addEventListener('keydown', this.handleCtrlDown, false)
        window.addEventListener('blur', this.releaseCtrl, false)
        // Screen calibration and grid geometry both change how wide a second is drawn.
        this.addPropertyChangeHandler('app.screenPPI', this.screenPpiChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.grid`, this.gridChanged)
        // Epoch-mode and channel layout reactivity is driven by the interface-scoped `setting-changed` event that
        // INTERFACE.setFieldValue emits, so dialog changes and external setFieldValue calls
        // both reach here.
        this.unsubscribeSettings = window.__EPICURRENTS__.EVENT_BUS?.addScopedEventListener(
            InterfaceEvents.SETTING_CHANGED,
            this.handleInterfaceSettingChange.bind(this),
            this.ID,
            EventScopes.INTERFACE,
            'after',
        ) ?? null
        // Answer focused-epoch requests so a consumer that subscribes after the last change (e.g. a
        // panel mounting mid-recording) can pull the current epoch instead of waiting for the next
        // navigation.
        this.unsubscribeEpochRequest = window.__EPICURRENTS__.EVENT_BUS?.addScopedEventListener(
            InterfaceEvents.REQUEST_EPOCH,
            this.emitFocusedEpoch.bind(this),
            this.ID,
            EventScopes.INTERFACE,
            'after',
        ) ?? null
        // Let a consumer step the focused epoch (e.g. advance after labelling one).
        this.unsubscribeStepEpoch = window.__EPICURRENTS__.EVENT_BUS?.addScopedEventListener(
            InterfaceEvents.STEP_EPOCH,
            this.handleStepEpoch.bind(this),
            this.ID,
            EventScopes.INTERFACE,
            'after',
        ) ?? null
        // Publish the initial epoch for any consumer already listening.
        this.emitFocusedEpoch()
        this.unsubscribeActions = this.$store.subscribeAction((action) => {
            if (action.type === 'redo-action') {
                this.redoAction()
            } else if (action.type === 'undo-action') {
                this.undoAction()
            }
        })
        // Module properties announce themselves, so these follow the value rather than the action
        // that happened to set it. `trend-visible` covers the toggle as well: it goes through the
        // same setter and so reports the same change.
        this.addPropertyChangeHandler(`${this.SCOPE}.cursor-tool`, this.cursorToolChanged)
        // The viewer opens with the page survey when the user has asked for it, unless its montage is a cascade.
        if ((this.SETTINGS.tools.surveyRange as Partial<typeof this.SETTINGS.tools.surveyRange>)?.openPageOnLoad) {
            this.startSurveyPage()
        }
        this.surveyMeasuredWith = this.surveyMeasureSettings()
        this.addPropertyChangeHandler(`${this.SCOPE}.tools.surveyRange`, this.surveySettingsChanged)
        // The survey's rows are shown in their channels' trace colours.
        this.addPropertyChangeHandler(`${this.SCOPE}.trace`, this.refreshSurveyRows)
        // Filters are in place by the time they are announced, so a survey measured on the change reads them.
        this.RESOURCE.onPropertyChange('filters', this.measureSurvey, this.ID)
        this.addPropertyChangeHandler(`${this.SCOPE}.open-sidebar`, this.openSidebarChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.report-open`, this.reportOpenChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.montage-editor`, this.montageEditorChanged)
        this.addPropertyChangeHandler(`${this.SCOPE}.trend-visible`, this.trendVisibleChanged)
        // Restore trend-strip visibility for this resource. If the user has previously
        // visited this resource, honour their last explicit choice (hide stays hidden
        // even if trend data exists). On a first visit, fall back to showing the strip
        // when the resource already has computed trend data.
        const lastKnown = trendVisibilityByResource.get(this.RESOURCE.id)
        const hasTrends = Object.keys(this.RESOURCE.trends || {}).length > 0
        // Dispatched rather than assigned, because the handler for this action is what calls
        // `ensureTrendSetup` — a deployment that opens the strip by default is asking for the
        // selected trend to be computed, and setting the flag directly would show an empty strip.
        this.$store.dispatch(
            'eeg.set-trend-visible',
            lastKnown ?? (this.SETTINGS.trends.showStrip || hasTrends)
        )
        if (this.video) {
            this.video.addEventListener('canplay', this.videoReady)
            this.video.addEventListener('enterpictureinpicture', this.videoEnteredPnP)
            this.video.addEventListener('leavepictureinpicture', this.videoLeftPnP)
            // Arrow keys will skip the video forward/backward if the element is allowed to keep focus
            this.video.onfocus = () => {
                this.video.blur()
            }
        }
        //const ONNX = window.__EPICURRENTS__.RUNTIME?.SERVICES.get('ONNX') as OnnxService
        //if (ONNX) {
        //    ONNX.resetProgress()
        //    ONNX.setSourceResource(this.RESOURCE)
        //}
        if (this.PYODIDE) {
            null
        }
        // Init signal cache monitoring.
        this.signalCacheChanged()
        // Load report categories, if needed.
        if (!this.reportSchemaManager.schemasLoaded) {
            this.reportSchemaManager.parseSchemas().then(() => {
                Log.debug('Report schemas loaded.', this.$options.name as string)
                this.reportWindow.category = 'eeg'
            }).catch((err) => {
                Log.error(`Could not load report schemas: ${err.message}`, this.$options.name as string)
            })
        }
    },
    beforeUnmount () {
        // Remember the user's current trend-strip choice so the next mount can restore it.
        if (this.RESOURCE?.id) {
            trendVisibilityByResource.set(this.RESOURCE.id, this.trendVisible)
        }
        // A view following the events under the cursor learns that the cursor is gone.
        this.cursorEvents.clear()
        // A survey belongs to the recording on view, and a measuring still waiting must not outlive the viewer.
        this.clearSurvey()
        // Clear possible undo and redo state.
        this.$store.commit('set-redoable-action', false)
        this.$store.commit('set-undoable-action', false)
        // Remove property update handlers
        this.RESOURCE?.removeAllEventListeners(this.ID)
        window.removeEventListener('keyup', this.handleKeyup, false)
        window.removeEventListener('keydown', this.handleCtrlDown, false)
        window.removeEventListener('blur', this.releaseCtrl, false)
        // The montage editor belongs to this view too; leaving it marked open would keep it from opening again.
        if (this.montageEditorWindow.target !== null) {
            this.$store.dispatch('eeg.set-montage-editor', null)
        }
        // The annotate tool belongs to this view, and leaves with it.
        if (this.activeCursorTool === 'annotate') {
            this.$store.dispatch('eeg.set-cursor-tool', null)
        }
        this.$store.dispatch('eeg.set-annotation-stamp', null)
        // Remove possible hanging promises
        this.resolvePlotUpdate = null
        // Unsubscribe from store
        this.removePropertyChangeHandlers()
        this.unsubscribeActions?.()
        this.unsubscribeSettings?.()
        this.unsubscribeEpochRequest?.()
        this.unsubscribeStepEpoch?.()
        this.unsubscribeUserMontages?.()
        // Cancel possible waiting animation frame
        if (this.nextAnimationFrame) {
            cancelAnimationFrame(this.nextAnimationFrame)
        }
        //const ONNX = this.$store.state.SERVICES.get('ONNX') as OnnxService
        //if (ONNX) {
        //    ONNX.setSourceResource(null)
        //}
    },
})
</script>

<style scoped>
.viewer {
    display: flex;
    height: 100%;
    overflow: hidden;
    width: 100%;
}
.main {
    flex: 1;
    height: 100%;
    position: relative;
}
    .timebase {
        position: absolute;
        inset: 0;
        pointer-events: none;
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
        /* An instant marked out with Ctrl selects no length, and keeps a sliver so it can be seen. */
        min-width: 2px;
    }
    .highlight-area {
        position: absolute;
        pointer-events: none;
    }
    .video {
        position: absolute;
        bottom: 0;
        right: 0;
        height: 360px;
        overflow: hidden;
        transition: opacity ease 0.25s;
    }
        .video:hover {
            opacity: 1 !important;
        }
        .video video {
            position: relative;
            height: 360px;
        }
        .video video::-webkit-media-controls-timeline {
            display: none;
        }
    .setup {
        position: absolute;
        inset: 0;
    }
        .setup > div {
            position: absolute;
            top: 50%;
            left: 80px;
            transform: translateY(-50%);
            padding: 2rem;
            font-size: 2rem;
            background-color: var(--epicv-background);
            opacity: 30%;
        }
.bottom-stack {
    /* Explicit pixel flex basis is bound inline via :style on each child (trend / navigator) —
       this is the only way to guarantee the two strips don't overlap when wa-split-panel's
       layout update lags behind the prop change. The CSS here only sets the layout direction. */
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
    overflow: hidden;
}
    .bottom-stack > .trend,
    .bottom-stack > .navigator {
        min-height: 0;
        overflow: hidden;
    }
</style>
