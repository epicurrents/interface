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
import { onUserMontagesChange } from "#store/userMontages"
import {
    DRAFT_MONTAGE,
    getPreviousMontage,
    isSessionMontage,
    isUserMontage,
    pinnedMontageSlots,
} from "../userMontages"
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
                joinRight: true,
                label: T('Montage', 'EegControls'),
                options: [] as DropdownItem[],
                reloadOn: ['resource:activeMontage', 'resource:montages'],
                type: 'menu',
                version: 0,
                width: '11rem',
            },
            {
                id: 'montage-rotate',
                enabled: false,
                iconName: 'arrow-right-arrow-left',
                joinLeft: true,
                label: T('Switch back to the previous montage', 'EegControls'),
                onclick: ['eeg.set-active-montage', null],
                reloadOn: ['resource:activeMontage', 'resource:montages'],
                type: 'button',
                version: 0,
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
            // Channel survey tool toggle.
            {
                id: 'survey',
                align: 'right',
                iconName: 'magnifying-glass-chart',
                joinLeft: true,
                joinRight: true,
                label: T('Survey amplitude and frequency on every channel', 'EegControls'),
                onclick: ['eeg.set-cursor-tool', 'survey'],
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
        const unsubscribeUserMontages = ref(null as (() => void) | null)
        return {
            controlsLeft,
            controlsRight,
            eegControls,
            ...context,
            // Unsubscribers
            unsubscribe,
            unsubscribeUserMontages,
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
        /**
         * Fill the montage menu: the core montages of each setup, the user's pinned montages with the keys that select
         * them, and the raw signals at the top level; the other shipped montages and all of the user's in submenus; and
         * the entries that open the montage editor.
         * @param c - The montage control.
         */
        buildMontageMenu (c: ControlElement) {
            const CORE = [/:avg$/, /:lon$/, /:rec$/, /:trv$/]
            const montages = this.RESOURCE.montages as BiosignalMontage[]
            const item = (montage: BiosignalMontage, suffix?: string): DropdownItem => ({
                enabled: true,
                id: montage.name,
                label: isUserMontage(montage) ? montage.label : this.$t(montage.label, {}, true),
                onclick: ['eeg.set-active-montage', montage.name],
                suffix,
            })
            const setupLabel = (montage: BiosignalMontage) => {
                const name = montage.setup?.name || 'unknown:unknown'
                return this.$t(montage.setup?.label || name.split(':')[1], {}, true)
            }
            const setups = [...new Set(montages.filter(m => !isUserMontage(m)).map(m => m.setup?.name))]
            const groups = [] as DropdownGroup[]
            for (const setup of setups) {
                const core = montages.filter(m => m.setup?.name === setup && CORE.some(r => m.name.match(r)))
                if (core.length) {
                    groups.push({ id: setup || '', items: core.map(m => item(m)), label: setupLabel(core[0]) })
                }
            }
            const modifier = this.$store.state.INTERFACE.app.hotkeyAltOrOpt ? 'Alt+Shift+' : 'Shift+'
            const pinned = pinnedMontageSlots(this.RESOURCE)
            if (pinned.length) {
                groups.push({
                    id: 'pinned-montages',
                    items: pinned.map((m, i) => item(m, `${modifier}${i + 1}`)),
                    label: '',
                })
            }
            const extras = montages.filter(m => !isUserMontage(m) && !CORE.some(r => m.name.match(r)))
            const userMontages = montages.filter(m => isUserMontage(m) && m.name !== DRAFT_MONTAGE)
            const draft = montages.find(m => m.name === DRAFT_MONTAGE)
            const active = this.RESOURCE.activeMontage
            const userItems = userMontages.map(m => item(m, isSessionMontage(m) ? this.$t('This session') : undefined))
            if (draft) {
                userItems.push({ ...item(draft), label: this.$t('Montage being edited') })
            }
            const others = [
                {
                    enabled: true,
                    id: 'raw-signals',
                    label: this.$t('Raw signals'),
                    onclick: ['eeg.set-active-montage', null],
                },
            ] as DropdownItem[]
            if (extras.length) {
                others.push({
                    enabled: true,
                    id: 'more-montages',
                    items: extras.map(m => {
                        const extra = item(m)
                        return setups.length > 1 ? { ...extra, suffix: setupLabel(m) } : extra
                    }),
                    label: this.$t('More montages'),
                    onclick: ['', null],
                })
            }
            others.push({
                enabled: true,
                id: 'user-montages',
                items: userItems.length ? userItems : [{
                    enabled: false,
                    id: 'no-user-montages',
                    label: this.$t('No montages of your own yet'),
                    onclick: ['', null],
                }],
                label: this.$t('Your montages'),
                onclick: ['', null],
            })
            groups.push({ id: 'other-montages', items: others, label: '' })
            c.groups = groups
            c.options = []
            c.value = active?.name || 'raw-signals'
            c.version++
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
                this.buildMontageMenu(control('active-montage'))
            }
            if (wants('montage-rotate') || wants('active-montage')) {
                const c = control('montage-rotate')
                const previous = getPreviousMontage(this.RESOURCE)
                const target = previous ? this.RESOURCE.montages.find(m => m.name === previous) : null
                c.enabled = previous !== undefined
                c.onclick = ['eeg.set-active-montage', previous ?? null]
                c.label = previous === undefined
                        ? this.$t('Switch back to the previous montage')
                        : this.$t('Switch back to {montage}', {
                              montage: target ? this.$t(target.label) : this.$t('Raw signals'),
                          })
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
            if (wants('survey')) {
                const c = control('survey')
                const isActive = this.$interface.store.modules.get('eeg')!.cursorToolActive === 'survey'
                c.value = isActive
                c.onclick = [
                    'eeg.set-cursor-tool',
                    isActive ? null : 'survey',
                ]
                c.label = isActive
                    ? this.$t(
                        'Surveying: drag across the plot for a range, then drag its edges or the range to move it'
                    )
                    : this.$t('Survey amplitude and frequency on every channel')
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
        // Pins and labels of the user's montages change without the recording's montage list changing.
        this.unsubscribeUserMontages = onUserMontagesChange(() => {
            this.constructControls('active-montage')
        })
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
        this.unsubscribeUserMontages?.()
        this.$store.state.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
</style>
