<template>
    <div data-component="app-menubar">
        <wa-dropdown v-for="(menu, idx) in visibleMenus"
            :key="`epicv-${$store.state.APP.id}-menubar-menu-${idx}-${menu.iteration}`"
            :open="menu.open"
            :stayOpenOnSelect="menu.stayOpen"
            @wa-select="handleItemSelect"
        >
            <wa-button slot="trigger"
                appearance="epicv"
                class="button"
                size="s"
                variant="brand"
                with-caret
            >
                {{ menu.label }}
            </wa-button>
                <template v-for="(item, idy) in menu.items"
                    :key="`epicv-${$store.state.APP.id}-menubar-menu-${idx}-item-${idy}`"
                >
                    <h2 v-if="item.type === 'header' && item.visible !== false" class="menu-subtitle">{{ item.label }}</h2>
                    <wa-divider v-else-if="item.type === 'divider' && item.visible !== false"></wa-divider>
                    <wa-dropdown-item v-else-if="item.type !== 'header' && item.type !== 'divider' && item.visible !== false"
                        :class="{ 'menu-leaf': item.type !== 'menu' }"
                        :data-keep-open="item.keepOpen ? 'true' : undefined"
                        :disabled="item.enabled === false"
                        :type="item.checkbox ? 'checkbox' : ''"
                        @click="() => item.enabled ? item.onclick?.() : null"
                        @wa-select="handleItemSelect"
                    >
                        <app-icon v-if="item.icon"
                            :empty="!getItemProperty(item, 'icon')"
                            :name="getItemProperty(item, 'icon')"
                            slot="icon"
                        ></app-icon>
                        {{ getItemProperty(item, 'label') }}
                        <span v-if="item.type === 'menu' && !item.suffix" class="gap">&nbsp;</span>
                        <app-icon v-if="item.suffix"
                            class="suffix"
                            :name="getItemProperty(item, 'suffix')"
                        ></app-icon>
                        <template v-for="(subItem, _idz) in item.items"
                            :key="`epicv-${$store.state.APP.id}-menubar-menu-${idx}-submenu-${idy}-item-${_idz}`"
                        >
                            <h2 v-if="subItem.type === 'header' && subItem.visible !== false"
                                slot="submenu"
                            >
                                {{ subItem.label }}
                            </h2>
                            <wa-divider v-else-if="subItem.type === 'divider' && subItem.visible !== false"
                                slot="submenu"
                            ></wa-divider>
                            <wa-dropdown-item v-else-if="subItem.type !== 'header' && subItem.type !== 'divider' && subItem.visible !== false"
                                :data-keep-open="subItem.keepOpen ? 'true' : undefined"
                                :disabled="subItem.enabled === false"
                                slot="submenu"
                                :type="subItem.checkbox ? 'checkbox' : ''"
                                @click="() => subItem.enabled ? subItem.onclick?.() : null"
                            >
                                <app-icon v-if="subItem.icon"
                                    :empty="!getItemProperty(subItem, 'icon')"
                                    :name="getItemProperty(subItem, 'icon')"
                                    slot="icon"
                                ></app-icon>
                                {{ getItemProperty(subItem, 'label') }}
                                <app-icon v-if="subItem.suffix"
                                    class="suffix"
                                    :name="getItemProperty(subItem, 'suffix')"
                                ></app-icon>
                            </wa-dropdown-item>
                        </template>
                    </wa-dropdown-item>
                </template>
        </wa-dropdown>
        <div class="separator"></div>
        <wa-dropdown
            class="options"
            placement="bottom-end"
            hoist
        >
            <wa-button
                appearance="epicv"
                class="button"
                slot="trigger"
                variant="brand"
            >
                <app-icon name="ellipsis" :label="$t('Options')"></app-icon>
            </wa-button>
            <template v-for="(item, _idx) in optionsMenu.items"
                :key="`epicv-${$store.state.APP.id}-menubar-options-${_idx}`"
            >
                <h2 v-if="item.type === 'header'">{{ item.label }}</h2>
                <wa-dropdown-item v-else
                    :type="item.checkbox ? 'checkbox' : ''"
                    @click="item.onclick"
                >
                    <app-icon v-if="item.icon"
                        :name="Array.isArray(item.icon) ? item.icon[item.selected ? 1 : 0] : item.icon"
                        slot="icon"
                    ></app-icon>
                    {{ Array.isArray(item.label) ? item.label[item.selected ? 1 : 0] : item.label }}
                    <app-icon v-if="item.suffix"
                        class="suffix"
                        :name="Array.isArray(item.suffix) ? item.suffix[item.selected ? 1 : 0] : item.suffix"
                    ></app-icon>
                </wa-dropdown-item>
            </template>
        </wa-dropdown>
    </div>
</template>

<script lang="ts">
/**
 * Menubar for displaying tradition dropdown menus.
 */
import { defineComponent, reactive } from "vue"
import { useStore } from "vuex"
import { useAppContext } from "#config"
import { getModuleProperty, isModuleProperty } from "#config/properties"
import { isTrendOffered, offeredTrends } from "#app/modules/eeg/config"
import {
    annotationSetName,
    applyAnnotationSetChoices,
    chooseAnnotationSetVisible,
} from "#app/views/biosignal/annotationSets"
import { montageEditorTarget } from "#app/modules/eeg/userMontages"
import { T } from "#i18n"
// Import this synchronously
import { MenuItem, MenubarItem } from "#types/interface"
import type { AnnotationSet, BiosignalResource, EpicurrentsApp } from "@epicurrents/core/types"
import type { EegResource } from "@epicurrents/eeg-module/types"
import { EpiCStore } from "#store"

// The subset of a study importer / exporter context the file menu reads. Kept structural so both
// the importer and exporter maps (which differ only in their `mode` union) satisfy it.
type MenuEntryContext = {
    modalities: string[],
    label: string,
    mode: string,
    loader: { studyImporter?: { fileTypes?: unknown, onlyAcceptedTypes?: unknown } | null },
}

export default defineComponent({
    name: 'AppMenubar',
    setup (_props, { emit }) {
        const store = useStore() as EpiCStore
        const APP = store.state.APP
        //////////////////      FILE      //////////////////
        const fileMenu = {
            id: 'file',
            enabled: true,
            items: [] as any[],
            iteration: 0,
            label: T('File', 'AppMenubar'),
            open: false,
        }
        // Build the file-open menu from the registered importers and exporters. One section per
        // modality, ordered alphabetically by the module's full name; the header and the
        // modality→name mapping come from the interface module's `moduleName` (matched on its
        // `code`), never a hard-coded list. Within a section the file/folder/URL modes of one format
        // share an id stem (`eeg/edf-file|folder|url`) and collapse into one submenu, labelled by the
        // shared prefix of their own labels — so the menu never re-declares a reader's extensions or
        // labels, and a newly registered module or reader appears here without editing this component.
        const moduleFullName = (code: string): string => {
            for (const mod of store.state.INTERFACE.modules.values()) {
                const moduleName = (mod as { moduleName?: { code?: string, full?: string } }).moduleName
                if (moduleName?.code === code && moduleName.full) {
                    return moduleName.full
                }
            }
            return code
        }
        // Longest shared prefix of a group's labels, trimmed of a trailing partial word — turns
        // "Open EDF file" / "…files from folder" / "…from URL" into the submenu label "Open EDF".
        const sharedLabel = (labels: string[]): string => {
            let prefix = labels[0] || ''
            for (const label of labels) {
                let i = 0
                while (i < prefix.length && prefix[i] === label[i]) {
                    i++
                }
                prefix = prefix.slice(0, i)
            }
            return (prefix.replace(/\s*\S*$/, '') || prefix).trim()
        }
        type MenuEntry = { key: string, context: MenuEntryContext, direction: 'import' | 'export' }
        // Terse label for a mode inside a format submenu, whose own label already names the format:
        // "From file" / "From folder" / "From URL" (or "To …" for an exporter).
        const modeLabel = (direction: 'import' | 'export', mode: string): string =>
            `${direction === 'export' ? 'To' : 'From'} ${mode === 'url' ? 'URL' : mode}`
        const buildItem = (entry: MenuEntry, label: string) => ({
            id: entry.key,
            enabled: true,
            closeParent: true,
            label,
            onclick: () => emit(
                `${entry.direction}-${entry.context.mode}`,
                {
                    protocol: entry.key,
                    types: entry.context.loader.studyImporter?.fileTypes || [],
                    excludeAll: entry.context.loader.studyImporter?.onlyAcceptedTypes,
                }
            ),
        })
        const sections = new Map<string, { full: string, groups: Map<string, MenuEntry[]> }>()
        const collect = (contexts: Iterable<[string, MenuEntryContext]>, direction: 'import' | 'export') => {
            for (const [key, context] of contexts) {
                for (const modality of context.modalities) {
                    let section = sections.get(modality)
                    if (!section) {
                        section = { full: moduleFullName(modality), groups: new Map() }
                        sections.set(modality, section)
                    }
                    // The id stem is the id without its trailing `-<mode>` segment: the modes of one
                    // format collapse to the same stem; other readers and exporters keep their own.
                    const stem = key.endsWith(`-${context.mode}`) ? key.slice(0, -(context.mode.length + 1)) : key
                    const group = section.groups.get(stem)
                    if (group) {
                        group.push({ key, context, direction })
                    } else {
                        section.groups.set(stem, [{ key, context, direction }])
                    }
                }
            }
        }
        collect(APP.studyImporters, 'import')
        collect(APP.studyExporters, 'export')
        for (const section of Array.from(sections.values()).sort((a, b) => a.full.localeCompare(b.full))) {
            const entries = [] as { direction: 'import' | 'export', item: any }[]
            for (const group of section.groups.values()) {
                // A group is built from importers or exporters, never both, so its direction is shared.
                const direction = group[0].direction
                let item: any
                if (group.length === 1) {
                    // A lone mode (or an exporter) has no submenu to carry context: keep its full label.
                    item = buildItem(group[0], T(group[0].context.label, 'AppMenubar'))
                } else {
                    // Collapse the format's modes into a submenu labelled by their shared prefix; the
                    // items inside can be terse because the submenu label already names the format.
                    const label = sharedLabel(group.map(entry => T(entry.context.label, 'AppMenubar')))
                    const items = group.map(entry =>
                        buildItem(entry, T(modeLabel(entry.direction, entry.context.mode), 'AppMenubar'))
                    )
                    item = { type: 'menu', label, items }
                }
                entries.push({ direction, item })
            }
            // Importers first, exporters last; alphabetical within each.
            entries.sort((a, b) =>
                a.direction !== b.direction
                    ? (a.direction === 'export' ? 1 : -1)
                    : (a.item.label || '').localeCompare(b.item.label || '')
            )
            fileMenu.items.push({ label: T(section.full, 'AppMenubar'), type: 'header' })
            fileMenu.items.push(...entries.map(entry => entry.item))
        }
        // Export targets the host registered. They can arrive after the menu is built, so the section is rebuilt
        // whenever the registry changes (`refreshExportTargets`), and each entry is enabled only while the active
        // recording is one the application will let go to that target and an exporter writes the target's format.
        const exportTargetEnabled = (name: string): boolean => {
            const app = window.__EPICURRENTS__.APP as EpicurrentsApp | null
            const resource = APP.activeDataset?.activeResources[0]
            if (!app || !resource) {
                return false
            }
            const target = app.getSignalExportTargets(resource).get(name)
            if (!target) {
                return false
            }
            for (const context of APP.studyExporters.values()) {
                const exporter = context.loader?.studyExporter as { format?: string } | null
                if (exporter?.format === target.format && context.modalities.includes(resource.modality)) {
                    return true
                }
            }
            return false
        }
        const exportTargetItems = (): any[] => {
            const targets = [...APP.signalExportTargets.entries()]
            if (!targets.length) {
                return []
            }
            return [
                { group: 'export-targets', label: T('Send recording to', 'AppMenubar'), type: 'header' },
                ...targets
                    .sort((a, b) => a[1].label.localeCompare(b[1].label))
                    .map(([name, target]) => ({
                        closeParent: true,
                        enabled: exportTargetEnabled(name),
                        group: 'export-targets',
                        id: `export-target:${name}`,
                        label: target.label,
                        onclick: () => emit('export-target', { target: name }),
                        reloadOn: [
                            ['set-active-resource'],
                            (item: MenuItem) => {
                                item.enabled = exportTargetEnabled(name)
                            }
                        ],
                    })),
            ]
        }
        fileMenu.items.push(...exportTargetItems())
        // Connector. The id marks where `refreshExportTargets` inserts the export-target section.
        fileMenu.items.push({
            id: 'connectors-header',
            label: T('Connectors', 'AppMenubar'),
            type: 'header',
        })
        fileMenu.items.push({
            id: 'add-connector',
            enabled: true,
            closeParent: true,
            label: T('Add a connector', 'AppMenubar'),
            onclick: () => emit(`add-connector`),
        })
        /**
         * Whether the active recording is read with its signal polarity corrected. Read off the
         * resource itself rather than mirrored into a module property, so the menu and the
         * recording cannot come to disagree.
         */
        const signalPolarityInverted = (): boolean => {
            const resource = APP.activeDataset?.activeResources[0] as BiosignalResource | undefined
            return (resource?.invertedSignals?.size || 0) > 0
        }
        /** The active recording, when it is an EEG recording. */
        const activeEegRecording = (): EegResource | null => {
            const resource = APP.activeDataset?.activeResources[0] as BiosignalResource | undefined
            return resource?.modality === 'eeg' ? resource as EegResource : null
        }
        /** Is an EEG recording open in the biosignal view. */
        const eegRecordingOpen = () => APP.view.name === 'biosignal' && activeEegRecording() !== null
        /** The annotation sets of the active recording, when it has any besides its default set. */
        const annotationSets = (): readonly AnnotationSet[] => {
            const resource = APP.activeDataset?.activeResources[0] as BiosignalResource | undefined
            const sets = resource?.annotationSets ?? []
            return sets.length > 1 ? sets : []
        }
        /**
         * One item per annotation set of the active recording, each showing and hiding its set, and below them one per
         * set that can be edited, choosing it as the one being edited, when there is a choice.
         */
        const annotationSetItems = () => {
            const sets = annotationSets()
            const open = sets.filter(set => !set.locked)
            const resource = APP.activeDataset?.activeResources[0] as BiosignalResource | undefined
            const items = sets.map(set => ({
                icon: ['', 'check'],
                id: `annotation-set:${set.id}`,
                enabled: true,
                keepOpen: true,
                // The number of events tells a set with nothing marked from one hidden.
                label: `${annotationSetName(set)} (${set.events.length})`,
                onclick: () => {
                    const current = annotationSets().find(s => s.id === set.id)
                    if (current && APP.activeDataset) {
                        chooseAnnotationSetVisible(APP.activeDataset.id, set.id, !current.visible)
                        resource?.setAnnotationSetVisible(set.id, !current.visible)
                    }
                },
                selected: set.visible,
            }))
            const choices = open.length < 2 ? [] : open.map(set => ({
                icon: ['', 'pencil'],
                id: `edit-annotation-set:${set.id}`,
                enabled: true,
                keepOpen: true,
                label: T('Edit: {name}', 'AppMenubar', { name: annotationSetName(set) }),
                onclick: () => {
                    resource?.setActiveAnnotationSet(set.id)
                },
                selected: set.id === resource?.activeAnnotationSet,
            }))
            return [
                ...items,
                ...(choices.length ? [{ id: 'edit-annotation-set-divider', type: 'divider' }] : []),
                ...choices,
            ] as unknown as MenuItem[]
        }
        const menubarItems = [
            fileMenu,
            ////////////////      EDIT      /////////////////
            {
                id: 'edit',
                enabled: true,
                items: [
                    {
                        icon: 'undo',
                        id: 'undo',
                        enabled: APP.hasUndoableAction,
                        label: T('Undo', 'AppMenubar'),
                        onclick: () => emit('undo-action'),
                        reloadOn: [
                            'set-undoable-action',
                            (item: MenuItem) => {
                                item.enabled = APP.hasUndoableAction
                            }
                        ],
                    },
                    {
                        icon: 'redo',
                        id: 'redo',
                        enabled: APP.hasRedoableAction,
                        label: T('Redo', 'AppMenubar'),
                        onclick: () => emit('redo-action'),
                        reloadOn: [
                            'set-redoable-action',
                            (item: MenuItem) => {
                                item.enabled = APP.hasRedoableAction
                            }
                        ],
                    },
                    // ── Montages — visible only while an EEG recording is open, since only EEG has the electrode
                    // positions the editor builds on. ──────────
                    {
                        type: 'header',
                        label: T('Montages', 'AppMenubar'),
                        visible: eegRecordingOpen(),
                        reloadOn: [
                            ['set-view', 'set-active-resource'],
                            (item: MenuItem) => {
                                item.visible = eegRecordingOpen()
                            }
                        ],
                    },
                    {
                        icon: 'plus',
                        id: 'new-montage',
                        enabled: true,
                        label: T('New montage…', 'AppMenubar'),
                        onclick: () => store.dispatch('eeg.set-montage-editor', 'new'),
                        visible: eegRecordingOpen(),
                        reloadOn: [
                            ['set-view', 'set-active-resource'],
                            (item: MenuItem) => {
                                item.visible = eegRecordingOpen()
                            }
                        ],
                    },
                    {
                        icon: 'pencil',
                        id: 'edit-montages',
                        enabled: true,
                        label: T('Edit montages…', 'AppMenubar'),
                        onclick: () => store.dispatch('eeg.set-montage-editor', montageEditorTarget(activeEegRecording())),
                        visible: eegRecordingOpen(),
                        reloadOn: [
                            ['set-view', 'set-active-resource'],
                            (item: MenuItem) => {
                                item.visible = eegRecordingOpen()
                            }
                        ],
                    },
                ] as Partial<MenuItem>[],
                iteration: 0,
                label: T('Edit', 'AppMenubar'),
                open: false,
                stayOpen: true,
            },
            ////////////////      DISPLAY      /////////////////
            {
                id: 'display',
                enabled: true,
                items: [
                    {
                        type: 'header',
                        label: T('Components', 'AppMenubar'),
                    },
                    {
                        icon: ['', 'check'],
                        id: 'controls',
                        enabled: APP.view.components.controls !== false,
                        keepOpen: true,
                        label: T('Controls', 'AppMenubar'),
                        onclick: () => emit('toggle-component', 'controls'),
                        selected: APP.uiComponentVisible.controls
                                  && APP.view.components.controls,
                        reloadOn: [
                            ['set-view', 'set-ui-component-visible'],
                            (item: MenuItem) => {
                                item.enabled = APP.view.components.controls !== false
                                item.selected = APP.uiComponentVisible.controls
                                                && APP.view.components.controls !== false
                            }
                        ],
                    },
                    {
                        icon: ['', 'check'],
                        id: 'navigator',
                        enabled: APP.view.components.navigator !== false,
                        keepOpen: true,
                        label: T('Navigator', 'AppMenubar'),
                        onclick: () => emit('toggle-component', 'navigator'),
                        selected: APP.uiComponentVisible.navigator
                                  && APP.view.components.navigator !== false,
                        reloadOn: [
                            ['set-view', 'set-ui-component-visible'],
                            (item: MenuItem) => {
                                item.enabled = APP.view.components.navigator !== false
                                item.selected = APP.uiComponentVisible.navigator
                                                && APP.view.components.navigator !== false
                            }
                        ],
                    },
                    {
                        icon: ['', 'check'],
                        id: 'footer',
                        enabled: APP.view.components.footer!== false,
                        keepOpen: true,
                        label: T('Footer', 'AppMenubar'),
                        onclick: () => emit('toggle-component', 'footer'),
                        selected: APP.uiComponentVisible.footer
                                  && APP.view.components.footer!== false,
                        reloadOn: [
                            ['set-view', 'set-ui-component-visible'],
                            (item: MenuItem) => {
                                item.enabled = APP.view.components.footer!== false
                                item.selected = APP.uiComponentVisible.footer
                                                && APP.view.components.footer!== false
                            }
                        ],
                    },
                    // ── Biosignal — visible only when the biosignal view is active. ──────────
                    // Header + items are toggled via `visible`; reloadOn flips them on `set-view`.
                    {
                        type: 'header',
                        label: T('Biosignal', 'AppMenubar'),
                        visible: APP.view.name === 'biosignal',
                        reloadOn: [
                            ['set-view'],
                            (item: MenuItem) => {
                                item.visible = APP.view.name === 'biosignal'
                            }
                        ],
                    },
                    {
                        // One item per annotation set of the open recording. Sets are added by the host, possibly after
                        // the recording has opened, so the items are rebuilt whenever the sets of the recording change
                        // (`followAnnotationSets`).
                        id: 'annotation-sets',
                        type: 'menu',
                        enabled: annotationSets().length > 0,
                        items: annotationSetItems(),
                        label: T('Annotations', 'AppMenubar'),
                        visible: APP.view.name === 'biosignal',
                        reloadOn: [
                            ['set-view', 'set-active-dataset', 'set-active-resource', 'annotation-sets-changed'],
                            (item: MenuItem) => {
                                item.enabled = annotationSets().length > 0
                                item.items = annotationSetItems()
                                item.visible = APP.view.name === 'biosignal'
                            }
                        ],
                    },
                    {
                        // Trends submenu. Top child toggles the strip's visibility; the rest is a
                        // radio-style picker for the trend TYPE displayed inside it. New types are
                        // added by appending entries below and dispatching `eeg.set-selected-trend`
                        // with their id. A type the deployment does not offer (`trends.enabled`) is
                        // disabled, and with none offered so is the whole submenu. The submenu
                        // itself follows the standard reloadOn pattern to hide outside the
                        // biosignal view.
                        id: 'trends',
                        type: 'menu',
                        enabled: offeredTrends().length > 0,
                        label: T('Trends', 'AppMenubar'),
                        visible: APP.view.name === 'biosignal',
                        reloadOn: [
                            ['set-view'],
                            (item: MenuItem) => {
                                item.visible = APP.view.name === 'biosignal'
                            }
                        ],
                        items: [
                            {
                                icon: ['', 'check'],
                                id: 'trend-strip',
                                enabled: offeredTrends().length > 0,
                                keepOpen: true,
                                label: T('Display trend', 'AppMenubar'),
                                onclick: () => store.dispatch('eeg.toggle-trend-visible'),
                                selected: getModuleProperty('eeg.trend-visible') === true,
                                reloadOn: [
                                    ['eeg.trend-visible', 'set-active-resource'],
                                    (item: MenuItem) => {
                                        item.selected = getModuleProperty('eeg.trend-visible') === true
                                    }
                                ],
                            },
                            {
                                type: 'header',
                                label: T('Trends', 'AppMenubar'),
                            },
                            {
                                icon: ['', 'check'],
                                id: 'trend-aeeg',
                                enabled: isTrendOffered('aeeg'),
                                keepOpen: true,
                                label: T('aEEG', 'AppMenubar'),
                                onclick: () => store.dispatch('eeg.set-selected-trend', 'aeeg'),
                                selected: getModuleProperty('eeg.selected-trend') === 'aeeg',
                                reloadOn: [
                                    ['eeg.selected-trend'],
                                    (item: MenuItem) => {
                                        item.selected = getModuleProperty('eeg.selected-trend') === 'aeeg'
                                    }
                                ],
                            },
                            {
                                icon: ['', 'check'],
                                id: 'trend-ratio',
                                enabled: isTrendOffered('ratio'),
                                keepOpen: true,
                                label: T('TAR / DAR / DTABR', 'AppMenubar'),
                                onclick: () => store.dispatch('eeg.set-selected-trend', 'ratio'),
                                selected: getModuleProperty('eeg.selected-trend') === 'ratio',
                                reloadOn: [
                                    ['eeg.selected-trend'],
                                    (item: MenuItem) => {
                                        item.selected = getModuleProperty('eeg.selected-trend') === 'ratio'
                                    }
                                ],
                            },
                            {
                                icon: ['', 'check'],
                                id: 'trend-pdbsi',
                                enabled: isTrendOffered('pdbsi'),
                                keepOpen: true,
                                label: T('pdBSI', 'AppMenubar'),
                                onclick: () => store.dispatch('eeg.set-selected-trend', 'pdbsi'),
                                selected: getModuleProperty('eeg.selected-trend') === 'pdbsi',
                                reloadOn: [
                                    ['eeg.selected-trend'],
                                    (item: MenuItem) => {
                                        item.selected = getModuleProperty('eeg.selected-trend') === 'pdbsi'
                                    }
                                ],
                            },
                            {
                                icon: ['', 'check'],
                                id: 'trend-spectrogram',
                                enabled: isTrendOffered('spectrogram'),
                                keepOpen: true,
                                label: T('Spectrogram', 'AppMenubar'),
                                onclick: () => store.dispatch('eeg.set-selected-trend', 'spectrogram'),
                                selected: getModuleProperty('eeg.selected-trend') === 'spectrogram',
                                reloadOn: [
                                    ['eeg.selected-trend'],
                                    (item: MenuItem) => {
                                        item.selected = getModuleProperty('eeg.selected-trend') === 'spectrogram'
                                    }
                                ],
                            },
                        ],
                    },
                    {
                        // Corrects a recording exported with a reversed sign: the samples themselves
                        // are negated as they are read, which is a different thing from the display
                        // polarity setting that only decides which way a trace is drawn. Toggling
                        // drops the cached samples, so the view reloads before it redraws.
                        icon: ['', 'check'],
                        id: 'signal-polarity',
                        enabled: true,
                        keepOpen: true,
                        label: T('Invert signal polarity', 'AppMenubar'),
                        onclick: () => store.dispatch('eeg.toggle-signal-polarity'),
                        selected: signalPolarityInverted(),
                        visible: APP.view.name === 'biosignal',
                        reloadOn: [
                            ['set-view', 'set-active-resource', 'eeg.toggle-signal-polarity'],
                            (item: MenuItem) => {
                                item.visible = APP.view.name === 'biosignal'
                                item.selected = signalPolarityInverted()
                            }
                        ],
                    },
                ] as Partial<MenuItem>[],
                iteration: 0,
                label: T('Display', 'AppMenubar'),
                open: false,
                stayOpen: true,
            },
            ////////////////      SETTINGS      ////////////////
            {
                id: 'settings',
                enabled: true,
                items: [
                    {
                        enabled: true,
                        icon: 'gear',
                        id: 'user-preferences',
                        label: 'User preferences',
                        onclick: () => emit('toggle-dialog', 'settings'),
                    },
                ] as MenuItem[],
                iteration: 0,
                label: T('Settings', 'AppMenubar'),
                open: false,
            },
            ////////////////      HELP      /////////////////
            {
                id: 'help',
                enabled: true,
                items: [
                    {
                        enabled: true,
                        icon: 'info-circle',
                        id: 'instructions',
                        label: 'Instructions',
                        onclick: () => emit('toggle-dialog', 'instructions'),
                    },
                    {
                        enabled: true,
                        icon: 'book',
                        id: 'manual',
                        label: 'Online manual',
                        onclick: () => emit('external-url', 'https://docs.epicurrents.io/#/docs/introduction'),
                        suffix: 'arrow-up-right-from-square',
                    },
                ] as MenuItem[],
                iteration: 0,
                label: T('Help', 'AppMenubar'),
                open: false,
            },
        ] as MenubarItem[]
        ////////////////      DOT MENU      /////////////////
        const options = reactive({
            anchor: 'right',
            enabled: true,
            icon: 'ellipsis-horizontal',
            id: 'options',
            items: [
                {
                    icon: ['expand', 'compress'],
                    id: 'expand',
                    label: [T('Expand viewer', 'AppMenubar'), T('Collapse viewer', 'AppMenubar')],
                    onclick: () => emit('toggle-expand'),
                    selected: false,
                },
                {
                    icon: ['arrows-maximize', 'arrows-minimize'],
                    id: 'fullscreen',
                    label: [T('Enter fullscreen', 'AppMenubar'), T('Exit fullscreen', 'AppMenubar')],
                    onclick: () => emit('toggle-fullscreen'),
                    selected: false,
                },
            ] as MenuItem[],
            iteration: 0,
            label: '',
            open: false,
            visible: true,
        } as MenubarItem)
        const visibleMenus = reactive([] as MenubarItem[])
        /** The recording whose annotation sets the menu follows. */
        let followedResource = null as null | BiosignalResource
        let unsubscribeActions = null as null | (() => void)
        let unsubscribeExportTargets = null as null | (() => void)
        let unsubscribeMutations = null as null | (() => void)
        return {
            exportTargetItems,
            fileMenu,
            followedResource,
            menubarItems,
            // Menubar options have a dedicated property
            options,
            visibleMenus,
            // Trigger an update in menubar
            // Ubsubscribe from store action
            unsubscribeActions,
            unsubscribeExportTargets,
            unsubscribeMutations,
            ...useAppContext(store, 'AppMenubar'),
        }
    },
    watch: {
        componentVisible: {
            deep: true,
            handler (value) {
                // Update display menu item properties if visible elements change. Skip items
                // whose id isn't a key in `componentVisible` (e.g. `trend-strip` manages its
                // own `selected` state via the item's `reloadOn` callback against the module's
                // `trend-visible` property) — otherwise this watcher would
                // overwrite their `item.selected` with `undefined` whenever any other component
                // visibility toggles.
                for (const menu of this.menubarItems) {
                    if (menu.id !== 'display') {
                        continue
                    }
                    for (const item of menu.items as MenuItem[]) {
                        if (!(item.id in value)) {
                            continue
                        }
                        // This requires a tiny timeout to work, $nextTick won't do!
                        window.setTimeout((() =>
                            item.selected = value[item.id]
                        ), 1)
                    }
                }
            }
        },
    },
    computed: {
        optionsMenu (): MenubarItem {
            // Don't overwrite original properties
            const menu = {...this.options}
            // Update possible label (in case locale has changed)
            if (menu.label) {
                menu.label = this.$t(menu.label)
            }
            if (this.options.items) {
                menu.items = []
                for (const rawItem of this.options.items as MenuItem[]) {
                    const item = {...rawItem}
                    if (item.id === 'expand') {
                        //console.log('expand', this.$store.state.INTERFACE.app.isExpanded)
                        item.selected = this.$store.state.INTERFACE.app.isExpanded
                    } else if (item.id === 'fullscreen') {
                        item.selected = this.$store.state.APP.isFullscreen
                    }
                    if (item.label) {
                        item.label = Array.isArray(item.label)
                                     ? this.$t(item.label[item.selected ? 1 : 0])
                                     : this.$t(item.label)
                    }
                    menu.items.push(item)
                }
            }
            return menu
        },
    },
    methods: {
        /**
         * Override the default I18n translate method.
         * Returns a component-specific translation (default) or a
         * general translation (fallback) for the given key string.
         */
        $t (key: string, params = {}) {
            return T(key, this.$options.name, params)
        },
        getItemProperty (item: MenuItem, property: 'icon' | 'label' | 'suffix') {
            const prop = item[property]
            return Array.isArray(prop)
                   ? prop[item.selected ? 1 : 0]
                   : prop
        },
        /**
         * Fire every menu item's `reloadOn` callback whose trigger list contains `triggerType`.
         * Recurses into `item.items` so sub-menu items (e.g. the Trends → aEEG selection radio
         * entry) react to broadcast actions/mutations even though only top-level items live
         * directly under `visibleMenus`.
         */
        /**
         * Collect every module property named as a `reloadOn` trigger by a visible menu item, so
         * each one can be watched once.
         */
        _reloadProperties (): string[] {
            const found = new Set<string>()
            const visit = (item: MenuItem) => {
                for (const trigger of item.reloadOn?.[0] || []) {
                    if (isModuleProperty(trigger)) {
                        found.add(trigger)
                    }
                }
                for (const sub of (item.items || []) as MenuItem[]) {
                    visit(sub)
                }
            }
            for (const menu of this.visibleMenus) {
                for (const item of menu.items) {
                    visit(item as MenuItem)
                }
            }
            return [...found]
        },
        _dispatchReload (triggerType: string) {
            const visit = (item: MenuItem) => {
                if (item.reloadOn && item.reloadOn[0].includes(triggerType)) {
                    item.reloadOn[1](item)
                }
                if (item.items?.length) {
                    for (const sub of item.items as MenuItem[]) {
                        visit(sub)
                    }
                }
            }
            for (const menu of this.visibleMenus) {
                for (const item of menu.items) {
                    visit(item as MenuItem)
                }
            }
        },
        /**
         * Follow the annotation sets of the active recording, in place of those of the one followed before, and show
         * them as the reader last chose in the dataset. A set added later gets its choice when it appears.
         */
        followAnnotationSets () {
            const dataset = this.$store.state.APP.activeDataset
            const active = dataset?.activeResources[0] as BiosignalResource | undefined
            if (this.followedResource?.id === active?.id) {
                return
            }
            this.followedResource?.removeAllEventListeners('AppMenubar')
            this.followedResource = active ?? null
            if (!dataset || !active) {
                return
            }
            const applied = new Set<string>()
            active.onPropertyChange(
                // The number of events is shown with each set, and an edit changes it.
                ['annotationSets', 'events'],
                () => {
                    applyAnnotationSetChoices(dataset.id, active, applied)
                    this._dispatchReload('annotation-sets-changed')
                },
                'AppMenubar',
            )
            applyAnnotationSetChoices(dataset.id, active, applied)
        },
        handleItemSelect (event: CustomEvent) {
            const selectedItem = event.detail.item as HTMLElement
            // Check if the selected item has a 'keepOpen' property.
            if (selectedItem.dataset.keepOpen) {
                event.preventDefault()
                // Don't propagate to possible parent dropdowns.
                event.stopPropagation()
            }
        },
        /**
         * Replace the export-target section of the file menu, in the menu definition and in its displayed copy, from
         * the targets currently registered.
         */
        refreshExportTargets () {
            const replaceSection = (items: any[]) => {
                const kept = items.filter(item => item.group !== 'export-targets')
                const at = kept.findIndex(item => item.id === 'connectors-header')
                kept.splice(at < 0 ? kept.length : at, 0, ...this.exportTargetItems())
                return kept
            }
            this.fileMenu.items = replaceSection(this.fileMenu.items)
            const shown = this.visibleMenus.find(menu => menu.id === 'file')
            if (shown) {
                shown.items = replaceSection(shown.items as any[]).map(item => ({ ...item }))
                shown.iteration = (shown.iteration || 0) + 1
            }
        },
        updateVisibleMenus () {
            for (const rawMenu of this.menubarItems.filter(menu => {
                    return menu.visible === undefined || menu.visible
                })
            ) {
                // Don't overwrite original properties
                const menu = {...rawMenu}
                // Update labels (in case locale has changed)
                if (menu.label) {
                    menu.label = this.$t(menu.label)
                }
                if (rawMenu.items) {
                    menu.items = []
                    for (const rawItem of rawMenu.items as MenuItem[]) {
                        const item = {...rawItem}
                        if (item.label) {
                            item.label = Array.isArray(item.label)
                                         ? this.$t(item.label[item.selected ? 1 : 0])
                                         : this.$t(item.label)
                        }
                        menu.items.push(item)
                    }
                }
                this.visibleMenus.push(menu)
            }
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
        this.updateVisibleMenus()
    },
    mounted () {
        // Subscribe to store actions
        // Two-phase subscription: the menu-close handling runs BEFORE the action handler (its
        // outcome is independent of state mutations), while the `reloadOn` dispatch runs AFTER so
        // that a callback reading state the action changed sees the new value. Vuex's default
        // `subscribeAction(handler)` fires `before`, which made such a tick lag one click behind.
        this.unsubscribeActions = this.$store.subscribeAction({
            before: (action) => {
                if (action.type === 'pointer-left-app' || action.type === 'overlay-clicked') {
                    // Close all open menus when pointer leaves the app area or the overlay is clicked
                    for (const menu of this.menubarItems) {
                        if (menu.open) {
                            menu.open = false
                        }
                    }
                    this.options.open = false
                }
            },
            after: (action) => {
                // Let menu items react to action types. Firing `after` the action handler ensures
                // the reloadOn callback reads the post-action state.
                this._dispatchReload(action.type)
            },
        })
        // Menu items may also name a module property as their trigger. Those announce themselves,
        // so the tick follows the value however it was changed rather than tracking each action
        // that can change it.
        for (const property of this._reloadProperties()) {
            this.addPropertyChangeHandler(property, () => this._dispatchReload(property))
        }
        // The host may register or remove export targets at any time.
        this.unsubscribeExportTargets = window.__EPICURRENTS__.EVENT_BUS?.addScopedEventListener(
            'signal-export-targets-changed',
            () => this.refreshExportTargets(),
            'AppMenubar',
            'application',
            'after'
        ) || null
        // Subscribe to store mutations
        this.unsubscribeMutations = this.$store.subscribe((mutation) => {
            if (mutation.type === 'set-fullscreen' || mutation.type === 'toggle-expand-viewer') {
            } else {
                this.followAnnotationSets()
                this._dispatchReload(mutation.type)
            }
        })
        this.followAnnotationSets()
    },
    beforeUnmount () {
        this.removePropertyChangeHandlers()
        this.followedResource?.removeAllEventListeners('AppMenubar')
        if (this.unsubscribeActions) {
            this.unsubscribeActions()
        }
        if (this.unsubscribeExportTargets) {
            this.unsubscribeExportTargets()
        }
        if (this.unsubscribeMutations) {
            this.unsubscribeMutations()
        }
    },
})
</script>

<style scoped>
[data-component="app-menubar"] {
    display: flex;
    height: 100%;
    font-size: 0.75rem !important;
    border-bottom: solid 1px var(--epicv-border) !important;
}
    .button,
    .button::part(base),
    .button::part(label),
    .button::part(prefix),
    .button::part(suffix),
    .button::part(caret) {
        height: 1.5rem;
        min-height: 1.5rem;
        line-height: 1.5rem;
        font-size: 0.75rem;
    }
    .button::part(base) {
        border: none;
        border-radius: 0;
        border-width: 0;
        box-shadow: none;
        outline: none;
        padding: 0 0.5rem;
        position: relative;
        /* Avoid covering the menubar border */
        top: -1px;
    }
    .button::part(base):focus-visible {
        /* Focused menu button highlight. */
        box-shadow: var(--epicv-button-focused);
    }
    .button::part(label) {
        padding: 0;
    }
    .button::part(caret) {
        margin-inline-start: 0.5em;
    }
    [data-component="app-menubar"] :deep(h2) {
            height: 1.25rem;
            /* The height less the 0.25em vertical paddings, which centers the text. */
            line-height: calc(1.25rem - 0.5em);
            /* A filled band sets section headers apart from the selectable items. The shadows carry it over the
               menu's 0.25rem side padding, since the margins are set as important in the wa-dropdown shadow CSS. */
            background-color: var(--epicv-background-highlight);
            box-shadow: -0.25rem 0 var(--epicv-background-highlight), 0.25rem 0 var(--epicv-background-highlight);
        }
        /* A header that opens a menu sits flush with its top edge. The header's own margin cannot be changed from here
           (see above), so a leading pseudo-element cancels it along with the menu's 0.25rem top padding. */
        [data-component="app-menubar"] wa-dropdown:has(> wa-button + h2)::part(menu)::before {
            content: '';
            margin: -0.25rem 0 -0.25em;
            font-size: var(--wa-font-size-smaller);
        }
        /* Headers slotted into a wa-dropdown-item's submenu don't get the styling that
           wa-dropdown applies to headers in its own #menu slot (its shadow CSS has
           `#menu ::slotted(h1..h6) { ... }`, but wa-dropdown-item has no equivalent rule).
           Replicate that ruleset here so submenu section headers look identical to the
           top-level Display-menu headers ("Biosignal", "Components", etc.). */
        [data-component="app-menubar"] :deep(wa-dropdown-item > h2) {
            display: block !important;
            margin: 0.25em 0 !important;
            padding: 0.25em 0.75em !important;
            color: var(--wa-color-text-quiet);
            font-family: var(--wa-font-family-body) !important;
            font-weight: var(--wa-font-weight-semibold) !important;
            font-size: var(--wa-font-size-smaller) !important;
        }
        [data-component="app-menubar"] wa-dropdown-item {
            height: 1.75rem;
            line-height: 1.75rem;
            font-size: 0.8rem;
            padding: 0 0.7rem;
        }
            /* Caret-less items (exporters, single-mode readers) and section subtitles get extra
               right padding so their label ends clearly left of a sibling submenu's caret. */
            [data-component="app-menubar"] wa-dropdown-item.menu-leaf {
                padding-right: 2rem;
            }
            [data-component="app-menubar"] :deep(h2.menu-subtitle) {
                padding-right: 2rem;
            }
            [data-component="app-menubar"] wa-dropdown-item::part(submenu) {
                /* Reset font size to preserve styles in submenus. */
                font-size: 1rem;
            }
        [data-component="app-menubar"] wa-dropdown-item::part(checked-icon) {
            width: 1.25rem;
        }
        [data-component="app-menubar"] wa-icon.end {
            margin-inline-start: 1.5em;
        }
        .gap {
            /* A hacky way to put a gap between the label and submenu chevron ONLY if there is a submenu. */
            display: inline-block;
            width: 0.5rem;
        }
    .separator {
        flex-grow: 1;
    }
    .options {
        position: relative;
    }
    .options::part(panel) {
        width: 100%;
    }
    .options::part(base) {
        width: 100%;
    }
    .options::part(checked-icon) {
        width: 1em;
    }
        .options .menu {
            right: 0;
        }
        .options .button::part(label) {
            padding: 0;
        }
</style>
