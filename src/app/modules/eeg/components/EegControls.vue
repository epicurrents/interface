<template>
    <controls-bar
        :controlsLeft="controlsLeft"
        :controlsRight="controlsRight"
        :sidebarOpen="sidebarOpen"
        v-on:reload="reloadComponent($event)"
        v-on:selected="handleInput"
    >
    </controls-bar>
</template>

<script lang="ts">
/**
 * This component is responsible for displaying all the tools and other control elements
 * of the interface.
 */
import { defineComponent, reactive, ref } from "vue"
import { T } from "#i18n"
//import { useStore } from "vuex"
import { BiosignalMontage } from "@epicurrents/core/types"
import { DropdownGroup, DropdownItem, ControlElement } from "#types/interface"
import ControlsBar from "#app/controls/ControlsBar.vue"
import {
    presentedFilterValues,
    presentedSensitivity,
    setupPresentation,
    useEegContext,
} from ".."
import { useStore } from "vuex"

// Child components
const CONTROLS = {
}

export default defineComponent({
    name: 'EegControls',
    components: {
        ControlsBar,
        ...CONTROLS,
    },
    props: {
        sidebarOpen: {
            type: Boolean,
            default: false,
        },
    },
    setup () {
        const store = useStore()
        const context = useEegContext(store, 'EegControls')
        const controlsLeft = ref([] as ControlElement[])
        const controlsRight = ref([] as ControlElement[])
        const eegControls = reactive([
            //////////////////      MONTAGE      //////////////////
            {
                id: 'active-montage',
                groups: [] as DropdownGroup[],
                label: T('Montage', 'EegControls'),
                options: [] as DropdownItem[],
                reloadOn: ['resource:activeMontage', 'resource:montages'],
                type: 'dropdown',
                version: 0,
                width: '11rem',
            },
            ////////////////      SENSITIVITY    //////////////////
            {
                id: 'sensitivity',
                groups: [] as DropdownGroup[],
                joinLeft: true,
                label: T('Sensitivity', 'EegControls'),
                navButtons: true,
                options: [] as DropdownItem[],
                reloadOn: ['resource:sensitivity'],
                type: 'dropdown',
                version: 0,
                width: '8rem',
            },
            //////////////////      TIMEBASE     //////////////////
            {
                id: 'timebase',
                groups: [] as DropdownGroup[],
                joinLeft: true,
                label: T('Timebase', 'EegControls'),
                navButtons: true,
                options: [] as DropdownItem[],
                reloadOn: ['resource:timebase', 'settings:eeg.epochMode.'],
                type: 'dropdown',
                version: 0,
                width: '6.5rem',
            },
            //////////////////      FILTERS      //////////////////
            {
                id: 'lowpass-filter',
                groups: [] as DropdownGroup[],
                joinLeft: true,
                label: T('Low', 'EegControls'),
                navButtons: true,
                options: [] as DropdownItem[],
                reloadOn: ['resource:filters'],
                type: 'dropdown',
                version: 0,
                width: '6.5rem',
            },
            {
                id: 'highpass-filter',
                groups: [] as DropdownGroup[],
                joinLeft: true,
                label: T('High'),
                navButtons: true,
                options: [] as DropdownItem[],
                reloadOn: ['resource:filters'],
                type: 'dropdown',
                version: 0,
                width: '6.5rem',
            },
            {
                id: 'notch-filter',
                groups: [] as DropdownGroup[],
                iconName: context.SETTINGS.notchDefaultFrequency ? 'arrow-down-to-arc' : undefined,
                joinLeft: true,
                label: T('Notch', 'EegControls'),
                options: [] as DropdownItem[],
                reloadOn: ['resource:filters'],
                type: context.SETTINGS.notchDefaultFrequency ? 'on-off' : 'dropdown',
                version: 0,
                width: '4.5rem',
            },
            // Inspect tool toggle.
            {
                id: 'inspect',
                align: 'right',
                iconName: 'magnifying-glass-waveform',
                joinRight: true,
                label: T('Inspect EEG segments', 'EegControls'),
                onclick: ['eeg.set-cursor-tool', 'inspect'],
                reloadOn: ['property:eeg.cursor-tool'],
                type: 'on-off',
                value: false,
                version: 0,
            },
            // Annotate tool toggle.
            {
                id: 'annotate',
                align: 'right',
                iconName: 'highlighter',
                joinLeft: true,
                joinRight: true,
                label: T('Annotate the signal', 'EegControls'),
                onclick: ['eeg.set-cursor-tool', 'annotate'],
                reloadOn: ['property:eeg.annotation-stamp', 'property:eeg.cursor-tool', 'resource:annotationsLocked'],
                type: 'on-off',
                value: false,
                version: 0,
            },
            // Sidebar toggle.
            {
                id: 'annotations',
                align: 'right',
                iconName: 'message-middle',
                joinLeft: true,
                joinRight: true,
                label: T('Toggle annotation tools', 'EegControls'),
                onclick: ['eeg.set-open-sidebar', 'annotations'],
                reloadOn: ['property:eeg.open-sidebar'],
                type: 'on-off',
                value: false,
                version: 0,
            },
            // Montage groups sidebar toggle.
            {
                id: 'montage-groups',
                align: 'right',
                iconName: 'layer-group',
                joinLeft: true,
                joinRight: true,
                label: T('Show or hide channel groups', 'EegControls'),
                onclick: ['eeg.set-open-sidebar', 'montage-groups'],
                reloadOn: ['property:eeg.open-sidebar', 'resource:activeMontage'],
                type: 'on-off',
                value: false,
                version: 0,
            },
            // Report window toggle.
            {
                id: 'report',
                align: 'right',
                iconName: 'file-lines',
                joinLeft: true,
                joinRight: true,
                label: T('Open report window', 'EegControls'),
                onclick: ['eeg.set-report-open', true],
                reloadOn: ['property:eeg.report-open'],
                type: 'on-off',
                value: false,
                version: 0,
            },
        ] as ControlElement[])
        // Unsubscribe from store mutations
        const unsubscribe = ref(null as (() => void) | null)
        return {
            controlsLeft,
            controlsRight,
            eegControls,
            ...context,
            // Unsubscribers
            unsubscribe,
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
        constructControls (id?: string) {
            // Reset controls
            if (id === undefined) {
                this.controlsLeft.splice(0)
                this.controlsRight.splice(0)
            }
            if (!this.RESOURCE || this.RESOURCE.modality !== 'eeg') {
                return
            }
            // Look a control up by id rather than array position, so the
            // descriptor array can be reordered (or grow) without breaking the
            // per-control build blocks.
            const control = (controlId: string) => this.eegControls.find(c => c.id === controlId)!
            const wants = (controlId: string) => id === undefined || id === controlId
            /**
             * Build a filter dropdown's options. A frequency outside `available` — the configured
             * default a research protocol calls for, or whatever the resource is filtered at — gets
             * a "Custom" entry at its numeric position, so the step buttons still move in frequency
             * order and the value stays reachable after the user has stepped away from it.
             */
            const filterOptions = (
                prefix: string,
                action: string,
                available: number[],
                current: number,
                configured: number,
            ) => {
                const items = available.map(filter => ({
                    id: `${prefix}-${filter}`,
                    enabled: true,
                    label: filter ? T(filter.toString(), 'LocaleNumbers') : '-',
                    onclick: [action, filter],
                    suffix: filter ? this.$t('Hz') : undefined,
                    value: filter,
                }) as DropdownItem)
                const custom = !available.includes(current) ? current
                             : !available.includes(configured) ? configured
                             : null
                if (custom === null) {
                    return { items, value: `${prefix}-${current}` }
                }
                const position = available.findIndex(filter => filter > custom)
                items.splice(position === -1 ? items.length : position, 0, {
                    id: `${prefix}-custom`,
                    enabled: true,
                    label: this.$t('Custom'),
                    onclick: [action, custom],
                    value: custom,
                })
                return { items, value: current === custom ? `${prefix}-custom` : `${prefix}-${current}` }
            }
            if (wants('active-montage')) {
                const c = control('active-montage')
                // Construct montages.
                c.groups = []
                const availableMontages = this.RESOURCE.montages
                const montageGroup = {
                    id: '',
                    label: '',
                    items: [] as DropdownItem[],
                } as DropdownGroup
                let currentGroup = null as DropdownGroup | null
                const startNewGroup = (montage: BiosignalMontage, force = false) => {
                    const setupName = montage.setup?.name || 'unknown:unknown'
                    const setupLabel = montage.setup?.label || setupName.split(':')[1]
                    if (currentGroup) {
                        const completeGroup = {...currentGroup}
                        c.groups!.push(completeGroup)
                    }
                    // Check if we have already loaded some montages into this group.
                    currentGroup = c.groups!.find(grp => grp.id === setupName) || null
                    if (!currentGroup || force) {
                        currentGroup = {...montageGroup}
                        currentGroup.id = setupName
                        // If this is a forced group change, it would have the same label, so don't display any.
                        currentGroup.label = force ? '' : this.$t(setupLabel, {}, true)
                        currentGroup.items = []
                    }
                }
                let coreAdded = false
                for (const montage of availableMontages as BiosignalMontage[]) {
                    const setupName = montage.setup?.name || 'unknown:unknown'
                    if (currentGroup?.id !== setupName) {
                        startNewGroup(montage)
                    }
                    if (!coreAdded && ![/:avg$/, /:lon$/, /:rec$/, /:trv$/].some(r => montage.name.match(r))) {
                        // We have added all the core montages, add a separator before the rest.
                        startNewGroup(montage, true)
                        coreAdded = true
                    }
                    currentGroup!.items.push({
                        id: montage.name,
                        enabled: true,
                        label: this.$t(montage.label),
                        onclick: ['eeg.set-active-montage', montage.name],
                    })
                }
                if (currentGroup) {
                    c.groups.push(currentGroup)
                }
                // Keep raw signals always on the bottom of the list as a separate option
                c.options = []
                c.options.push({
                    id: 'raw-signals',
                    enabled: true,
                    label: this.$t('Raw signals'),
                    onclick: ['eeg.set-active-montage', null],
                    value: null,
                })
                c.value = this.RESOURCE.activeMontage?.name || 'raw-signals'
                c.version++
            }
            if (wants('sensitivity')) {
                const c = control('sensitivity')
                // Construct sensitivity dropdown.
                const sensitivity = presentedSensitivity(this.SETTINGS, this.RESOURCE.setup?.name)
                const scale = sensitivity.scale || 1
                const availableSensitivities = sensitivity.availableValues
                c.options = []
                for (let i=0; i<availableSensitivities.length; i++) {
                    const sens = availableSensitivities[i]
                    c.options.push({
                        id: `sensitivity-${sens}`,
                        enabled: true,
                        label: `${sens}`,
                        onclick: ['eeg.set-sensitivity', sens*scale],
                        suffix: this.$t(`µV/cm`),
                        value: sens*scale,
                    })
                }
                const resourceSensitivity = Math.round(this.RESOURCE.sensitivity/scale)
                if (!availableSensitivities.includes(resourceSensitivity)) {
                    // Add a "custom" sensitivity option
                    c.options.push({
                        id: `sensitivity-custom`,
                        enabled: false,
                        label: this.$t('*' + resourceSensitivity.toFixed()),
                        onclick: ['', null],
                    })
                }
                if (availableSensitivities.includes(resourceSensitivity)) {
                    c.value = `sensitivity-${resourceSensitivity}`
                } else {
                    c.value = `sensitivity-custom`
                }
                c.version++
            }
            if (wants('timebase')) {
                const c = control('timebase')
                // Construct timebase.
                c.groups = []
                // A recording whose setup has timebases of its own is offered those, and only in the units they name.
                const presentation = setupPresentation(this.SETTINGS, this.RESOURCE.setup?.name)
                const ownTimebases = presentation?.timebases ?? null
                const timebaseTypes = Object.entries(this.SETTINGS.timebase)
                                            .filter(([tbName]) => !ownTimebases || ownTimebases[tbName]?.length)
                timebaseTypes.sort((a, b) => a[0].localeCompare(b[0]))
                for (const [tbName, timebase] of timebaseTypes) {
                    const tbGroup = {
                        id: `timebase-${tbName}`,
                        label: '', // The dropdown is too narrow for a label.
                        items: [] as DropdownItem[],
                    } as DropdownGroup
                    const availableTimebases = ownTimebases?.[tbName] ?? timebase.availableValues
                    for (const tb of availableTimebases) {
                        tbGroup.items.push({
                            id: `timebase-${tbName}-${tb}`,
                            enabled: true,
                            label: T(tb.toString(), 'LocaleNumbers'),
                            onclick: ['eeg.set-timebase', [tbName, tb]],
                            suffix: this.$t(timebase.unit),
                            value: tb,
                        })
                    }
                    c.groups.push(tbGroup)
                }
                if (this.SETTINGS.epochMode.enabled && this.SETTINGS.epochMode.epochLength) {
                    c.enabled = false
                    c.placeholder = `${this.SETTINGS.epochMode.epochLength}`
                    c.value = ''
                } else {
                    c.enabled = true
                    c.value = `timebase-${this.RESOURCE.timebaseUnit}-${this.RESOURCE.timebase}`
                }
                c.version++
            }
            if (wants('lowpass-filter')) {
                const c = control('lowpass-filter')
                const filters = this.SETTINGS.filters.highpass
                const available = presentedFilterValues(this.SETTINGS, this.RESOURCE.setup?.name, 'highpass')
                const options = filterOptions('low-filter', 'eeg.set-highpass-filter', available,
                                              this.RESOURCE.filters.highpass, filters.default)
                c.options = options.items
                c.value = options.value
                c.version++
            }
            if (wants('highpass-filter')) {
                const c = control('highpass-filter')
                const filters = this.SETTINGS.filters.lowpass
                const available = presentedFilterValues(this.SETTINGS, this.RESOURCE.setup?.name, 'lowpass')
                const options = filterOptions('high-filter', 'eeg.set-lowpass-filter', available,
                                              this.RESOURCE.filters.lowpass, filters.default)
                c.options = options.items
                c.value = options.value
                c.version++
            }
            if (wants('notch-filter')) {
                const c = control('notch-filter')
                c.options = []
                if (c.type === 'dropdown') {
                    const filters = this.SETTINGS.filters.notch
                    const available = presentedFilterValues(this.SETTINGS, this.RESOURCE.setup?.name, 'notch')
                    const options = filterOptions('notch-filter', 'eeg.set-notch-filter', available,
                                                  this.RESOURCE.filters.notch, filters.default)
                    c.options = options.items
                    c.value = options.value
                } else {
                    // This is a toggle control.
                    const isActive = this.RESOURCE.filters.notch === this.SETTINGS.notchDefaultFrequency
                    c.onclick = [
                        'eeg.set-notch-filter',
                        isActive ? 0 : this.SETTINGS.notchDefaultFrequency,
                    ]
                    c.value = isActive
                }
                c.version++
            }
            if (wants('annotate')) {
                const c = control('annotate')
                const module = this.$interface.store.modules.get('eeg')!
                const isActive = module.cursorToolActive === 'annotate'
                // The tooltip says what a click does, and names the annotation stamped while there is one.
                c.enabled = !this.RESOURCE.annotationsLocked
                c.value = isActive
                c.onclick = [
                    'eeg.set-cursor-tool',
                    isActive ? null : 'annotate',
                ]
                c.label = !isActive
                    ? this.$t('Annotate the signal')
                    : module.annotationStamp
                    ? this.$t('Stamping {name}: click for a copy, drag for a span', { name: module.annotationStamp })
                    : this.$t('Annotating: click for an event, drag for a span, hold Shift for a global one')
                c.version++
            }
            if (wants('inspect')) {
                const c = control('inspect')
                const isActive = this.$interface.store.modules.get('eeg')!.cursorToolActive === 'inspect'
                // Inspect tool toggle.
                c.value = isActive
                c.onclick = [
                    'eeg.set-cursor-tool',
                    isActive ? null : 'inspect',
                ]
                c.version++
            }
            if (wants('report')) {
                const c = control('report')
                const isActive = this.$interface.store.modules.get('eeg')!.isReportOpen
                // Report window toggle.
                c.value = isActive
                c.onclick = [
                    'eeg.set-report-open',
                    !isActive,
                ]
                c.label = isActive ? this.$t('Close report window') : this.$t('Open report window')
                c.version++
            }
            if (wants('annotations')) {
                const c = control('annotations')
                const isActive = this.$interface.store.modules.get('eeg')!.openSidebar === 'annotations'
                // Annotations sidebar toggle.
                c.value = isActive
                c.onclick = [
                    'eeg.set-open-sidebar',
                    isActive ? null : 'annotations',
                ]
                c.version++
            }
            if (wants('montage-groups')) {
                const c = control('montage-groups')
                const isActive = this.$interface.store.modules.get('eeg')!.openSidebar === 'montage-groups'
                // Montage groups sidebar toggle; a montage built from a flat template has no groups to show.
                c.enabled = isActive || !!this.RESOURCE.activeMontage?.groups.length
                c.value = isActive
                c.onclick = [
                    'eeg.set-open-sidebar',
                    isActive ? null : 'montage-groups',
                ]
                c.version++
            }
            // Finally, push controls to their places.
            if (id === undefined) {
                this.controlsLeft.push(...this.eegControls.filter(c => (!c.align || c.align === 'left')))
                this.controlsRight.push(...this.eegControls.filter(c => (c.align === 'right')))
            }
        },
        handleInput (event: any) {
            if (event.onclick && event.onclick.length === 2) {
                this.$store.dispatch(event.onclick[0], event.onclick[1])
            }
        },
        reloadComponent (component: ControlElement) {
            component.version++
            this.constructControls()
        },
    },
    beforeMount () {
        // Add component styles to shadow root
        //this.$store.dispatch(
        //  'add-component-styles',
        //  { component: this.$options.name, styles: this.$options.__scopeId }
        //)
    },
    mounted () {
        this.unsubscribe = this.$store.subscribe((_mutation) => {})
        this.$store.state.addEventListener('set-active-resource', (event) => {
            if ((event.detail.payload as { modality: string })?.modality === 'eeg') {
                this.$nextTick(() => {
                    this.RESOURCE = useEegContext(this.$store, this.$options.name).RESOURCE
                    this.constructControls()
                })
            }
        }, this.ID)
        // Wait for web components to be ready before constructing the controls.
        requestAnimationFrame(() => {
            this.constructControls()
        })
    },
    beforeUnmount () {
        // Unsubscribe from actions
        if (this.unsubscribe) {
            this.unsubscribe()
        }
        this.$store.state.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
</style>
