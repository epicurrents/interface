/**
 * Expanded EMG module configuration for the interface part. These settings are pretty much a copy of the EEG module
 * settings for testing purposes and must be updated to fit the needs of the EMG module.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

import { safeObjectFrom } from '@epicurrents/core/util'
import { SettingsValue, type SettingsColor } from '@epicurrents/core/types'
import { type EmgInterfaceSettings } from './types'
import type {
    DropdownGroup,
    DropdownItem,
} from "#types/interface"
import type { InterfaceModuleSchema } from '#types/config'
import { getInputForSetting, getSettingForInput } from '#config'

/**
 * Helper type for the input/setting converters.
 */
export type MenuValueMap = {
    fields: {
        setting?: string
        valueMap?: [SettingsValue, (string | number | boolean)][]
    }[]
}

export const schemas: InterfaceModuleSchema = safeObjectFrom({
    module: 'emg',
    controls: [
        ////////////////      SENSITIVITY    //////////////////
        {
            id: 'sensitivity',
            groups: [] as DropdownGroup[],
            joinLeft: true,
            label: 'Sensitivity',
            options: [] as DropdownItem[],
            reloadOn: ['resource:sensitivity'],
            type: 'dropdown',
            version: 0,
            width: '6.5rem',
        },
    ],
    instructions: {
        content: '',
        description: 'EMG module instructions.',
        label: {
            full: 'Electromyography',
            short: 'EMG',
        },
    },
    settings: {
        description: 'Electromyography settings.',
        fields: [
            {
                text: 'Memory management',
                type: 'subtitle',
                info: 'Control how EMG resource memory is being managed.',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.useMemoryManager',
                text: 'Use the application memory manager with EMG resources.',
                type: 'setting',
                memoryManager: true,
                reloadTooltip: 'Change only applies to files opened after the setting is changed.',
                requiresReload: true,
                width: '3em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.unloadOnClose',
                text: 'Unload cached signal data when EMG resources are closed.',
                type: 'setting',
                width: '3em',
            },
            {
                text: 'Display options',
                type: 'subtitle',
                info: 'Alter the default appearance of EEG traces.',
            },
            {
                component: 'settings-dropdown',
                options: [
                    { label: 'WebGL (fast, every trace one pixel wide)', value: 'auto' },
                    { label: '2D canvas (slower, traces of any width)', value: 'canvas' },
                ],
                setting: 'emg.plotRenderer',
                text: 'How EMG traces are drawn.',
                type: 'setting',
                width: '60%',
            },
            {
                component: 'settings-number',
                setting: 'emg.trace.width',
                min: 0.5,
                max: 5,
                step: 0.5,
                requires: {
                    setting: 'emg.plotRenderer',
                    value: 'canvas',
                    otherwise: 1,
                    tooltip: 'Only the 2D canvas draws traces of another width than one pixel.',
                },
                text: 'Width of the EMG traces in pixels.',
                type: 'setting',
                width: '3em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.downsampleToPixels',
                text: 'Draw no more of a signal than the screen can show (faster on densely sampled views).',
                type: 'setting',
                width: '3em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.displayPolarity',
                text: 'Invert EMG trace polarity.',
                type: 'setting',
                valueMap: [[1, false], [-1, true]],
                width: '3em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.antialiasing',
                text: 'Apply antialiasing to EMG traces.',
                type: 'setting',
                width: '3em',
            },
            {
                text: 'Color options',
                type: 'subtitle',
                info: 'Select the color of the EMG traces.',
            },
            {
                component: 'settings-colorpicker',
                setting: 'emg.trace.color',
                text: 'Default color of the EMG traces.',
                type: 'setting',
                width: '3em',
            },
            {
                text: 'Grid options',
                type: 'subtitle',
                info: 'Change the properties of the background grid.',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.grid.major.show',
                text: 'Display major grid lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-number',
                setting: 'emg.grid.major.width',
                min: 1,
                max: 5,
                text: 'Width of the major grid in pixels.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-colorpicker',
                setting: 'emg.grid.major.color',
                text: 'Color of the major grid lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.grid.minor.show',
                text: 'Display minor grid lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-number',
                setting: 'emg.grid.minor.width',
                min: 1,
                max: 5,
                text: 'Width of the minor grid in pixels.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-colorpicker',
                setting: 'emg.grid.minor.color',
                text: 'Color of the minor grid lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                text: 'Channel isoelectric lines',
                type: 'subtitle',
                info: 'Change the properties of the isoelectric line for signals.',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.isoelLine.show',
                text: 'Display channel isoelectric lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-number',
                setting: 'emg.isoelLine.width',
                min: 1,
                max: 5,
                text: 'Width of the isoelectric lines in pixels.',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-colorpicker',
                setting: 'emg.isoelLine.color',
                text: 'Color of the isoelectric lines.',
                type: 'setting',
                width: '3.25em',
            },
            {
                text: 'Epoch mode options',
                type: 'subtitle',
                info: 'Options to control epoch-based data browsing.',
            },
            // Not adding these to the _userDefinable object will prevent them from being saved in the cookie.
            {
                component: 'settings-checkbox',
                setting: 'emg.epochMode.enabled',
                text: 'Use epoch-based data browsing (requires setting an epoch length).',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-checkbox',
                setting: 'emg.epochMode.onlyFullEpochs',
                text: 'Only display full epochs (hide possible partial last epoch).',
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-number',
                setting: 'emg.epochMode.epochLength',
                text: 'Length of a single epoch in seconds (set to zero to disable).',
                min: 0,
                max: 60,
                zeroMeansOff: true,
                type: 'setting',
                width: '3.25em',
            },
            {
                text: 'Cascade options',
                type: 'subtitle',
                info: 'Options for the cascade view, which stacks consecutive pages of one channel as rows.',
            },
            {
                component: 'settings-number',
                setting: 'emg.cascade.rowCount',
                text: 'Number of rows in the cascade.',
                min: 2,
                max: 30,
                type: 'setting',
                width: '3.25em',
            },
            {
                component: 'settings-dropdown',
                options: [
                    { label: 'Clear the rows and start over', value: 'clear' },
                    { label: 'Draw over the previous rows', value: 'overwrite' },
                ],
                setting: 'emg.cascade.sweep',
                text: 'What playback does once the last row has been drawn.',
                type: 'setting',
                width: '60%',
            },
            {
                component: 'settings-number',
                setting: 'emg.cascade.eraseWidth',
                text: 'Width of the blank ahead of the signal when drawing over previous rows, in percent of a row.',
                min: 1,
                max: 50,
                type: 'setting',
                width: '3.25em',
            },
        ],
        label: {
            full: 'Electromyography ',
            short: 'EMG',
        },
    },
    // Reference these for easier access.
    getInputForSetting: (
        field: string, value: SettingsValue
    ) => getInputForSetting(
        field, value, schemas.settings.fields, settings
    ),
    getSettingForInput: (
        field: string, input: string | number | boolean
    ) => getSettingForInput(
        field, input, schemas.settings.fields, settings
    ),
})

export const settings: EmgInterfaceSettings = safeObjectFrom({
    _userDefinable: {
        'antialiasing': Boolean,
        'annotations.saveToDataset': Boolean,
        'cascade.eraseWidth': Number,
        'cascade.rowCount': Number,
        'cascade.sweep': String,
        'channelSpacing': Number,
        'displayPolarity': Number,
        'downsampleToPixels': Boolean,
        'filters.highpass.default': Number,
        'filters.lowpass.default': Number,
        'filters.notch.default': Number,
        'grid.major.color': String,
        'grid.major.show': Boolean,
        'grid.major.width': Number,
        'grid.minor.color': String,
        'grid.minor.show': Boolean,
        'grid.minor.width': Number,
        'isoelLine.color': String,
        'isoelLine.show': Boolean,
        'isoelLine.width': Number,
        'plotRenderer': String,
        'trace.color': String,
        'trace.width': Number,
        'useMemoryManager': Boolean,
        'unloadOnClose': Boolean,
    },
    annotations: {
        classes: {
            default: {
                codes: {},
                color: [0, 0, 1, 0.75] as SettingsColor,
                label: 'Event',
                name: 'event',
                quickCode: 0,
            },
        },
        color: [0, 0, 1, 0.75] as SettingsColor,
        containWithinRecording: true,
        offerSubmit: false,
        saveToDataset: false,
        typeColors: {},
        width: 1,
    },
    antialiasing: false,
    border: {
        bottom: {
            color: [0.8, 0.8, 0.8, 1] as SettingsColor,
            style: 'solid',
            width: 1,
        },
        left: {
            color: [0.8, 0.8, 0.8, 1] as SettingsColor,
            style: 'solid',
            width: 0,
        },
    },
    cascade: {
        eraseWidth: 10,
        rowCount: 10,
        sweep: 'clear',
    },
    channelSpacing: 1,
    compatibleView: 'biosignal',
    continuousBrowseDelay: 500,
    continuousBrowseInterval: 100,
    controlsBarHeight: '2.5rem',
    cursor: {
        active: {
            color: [0.5, 0, 0, 0.4] as SettingsColor,
            width: 2,
        },
        main: {
            color: [0.5, 0, 0, 0.4] as SettingsColor,
            width: 2,
        }
    },
    displayPolarity: -1,
    downsampleLimit: 3000,
    downsampleToPixels: false,
    epochMode: {
        enabled: false,
        epochLength: 0,
        onlyFullEpochs: false,
    },
    filters: {
        highpass: {
            availableValues: [],
            default: 0,
        },
        lowpass: {
            availableValues: [],
            default: 0,
        },
        notch: {
            availableValues: [0, 50, 60],
            default: 0,
        },
    },
    grid: {
        major: {
            show: false,
            color: [0, 0, 0, 0.25] as SettingsColor,
            style: 'solid',
            width: 2,
        },
        minor: {
            show: false,
            color: [0, 0, 0, 0.15] as SettingsColor,
            style: 'solid',
            width: 1,
        },
        intersections: {
            show: true,
            color: [0, 0, 0, 0.25] as SettingsColor,
            style: 'solid',
            width: 2,
        },
    },
    groupGap: 0.5,
    highlights: {
        showCollars: true,
    },
    hotkeys: {
        annotation: {
            code: 'KeyA',
            control: false,
            key: 'a',
            shift: false,
        },
        examine: {
            code: 'KeyE',
            control: false,
            key: 'e',
            shift: false,
        },
        inspect: {
            code: 'KeyI',
            control: false,
            key: 'i',
            shift: false,
        },
        notch: {
            code: 'KeyN',
            control: false,
            key: 'n',
            shift: false,
        },
    },
    isoelLine: {
        show: false,
        color: [0.9, 0.9, 0.9, 1] as SettingsColor,
        style: 'solid',
        width: 1,
    },
    markers: {
        active: {
            color: [0, 0.25, 0.75, 1] as SettingsColor,
            style: 'line',
            width: 2,
        },
        focused: {
            color: [0, 0, 1, 1] as SettingsColor,
            style: 'line',
            width: 2,
        },
        inactive: {
            color: [0, 0, 0, 0.4] as SettingsColor,
            style: 'line',
            width: 2,
        },
    },
    minSignalSelection: 0.002,
    navigator: {
        annotationColor: [0, 0, 1, 0.5] as SettingsColor,
        borderColor: [0, 0, 0, 0.2] as SettingsColor,
        cachedColor: [0, 0.75, 0, 0.5] as SettingsColor,
        interruptionColor: [1, 0, 0, 0.5] as SettingsColor,
        loadedColor: [0, 0.35, 0, 0.5] as SettingsColor,
        loadingColor: [0.05, 0.20, 0.05, 0.5] as SettingsColor,
        signalColor: [0, 0.4, 0.9, 0.5] as SettingsColor,
        theme: 'default',
        tickColor: [0, 0, 0, 0.2] as SettingsColor,
        viewBoxColor: [1, 0.2, 0.2, 0.25] as SettingsColor,
    },
    notchDefaultFrequency: 50,
    pageLength: 0, // Not used in EMG.
    plotRenderer: 'auto',
    scale: {
        availableValues: [-9, -6, -3, -2, -1, 0, 1, 2, 3, 6, 9],
        default: 0,
    },
    selectionBound: {
        color: [0.5, 0, 0.5, 0.25] as SettingsColor,
        style: 'dashed',
        width: 2,
    },
    sensitivity: {
        // Sensitivity units must be integers as they are rounded to account for float errors from scaling.
        uvPerD: {
            availableValues: [10, 20, 30, 50, 70, 100, 200, 300, 400, 500, 1000, 2000, 3000, 5000],
            default: 300,
            scale: 1e-6,
        },
    },
    sensitivityUnit: 'uvPerD',
    services: {},
    timebase: {
        msPerD: {
            availableValues: [5, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50],
            default: 10,
            label: 'ms/Div',
            unit: 'ms/D',
        },
    },
    timebaseUnit: 'msPerD',
    timeline: {
        labelSpacing: 2,
    },
    tools: {
        cursorLine: {
            color: [0.5, 0, 0, 0.4] as SettingsColor,
            style: 'solid',
            width: 2,
        },
        excludeArea: {
            color: [0.5, 0.5, 0.5, 0.2] as SettingsColor,
            style: 'solid',
            width: 1,
        },
        guideLine: {
            color: [0.5, 0.5, 0.5, 0.25] as SettingsColor,
            style: 'solid',
            width: 1,
        },
        guideLineSymbol: {
            color: [0.5, 0.5, 0.5, 0.5] as SettingsColor,
        },
        highlightArea: {
            color: [1, 1, 0.5, 0.5] as SettingsColor,
        },
        poiMarkerLine: {
            color: [0.9, 0.7, 0.6, 1] as SettingsColor,
            dasharray: [2, 1],
            style: 'dashed',
            width: 1,
        },
        poiMarkerCircle: {
            color: [0.9, 0.7, 0.6, 1] as SettingsColor,
            radius: 5,
            style: 'solid',
            width: 2,
        },
        signals: [
            {
                color: [0, 0.4, 0.9, 1] as SettingsColor,
                style: 'solid',
                width: 1,
            },
            {
                color: [0.75, 0, 0.2, 1] as SettingsColor,
                style: 'solid',
                width: 1,
            },
            {
                color: [0, 0.6, 0.2, 1] as SettingsColor,
                style: 'solid',
                width: 1,
            },
        ],
        signalBaseline: {
            color: [0.9, 0.8, 0.8, 1] as SettingsColor,
            dasharray: [8, 2],
            style: 'dashed',
            width: 1,
        },
    },
    trace: {
        color: [0, 0, 0, 1] as SettingsColor,
        colorSides: false,
        highlight: {
            color: [1, 0, 0, 0.2] as SettingsColor,
        },
        selections: {
            color: [0, 0, 1, 0.075] as SettingsColor,
        },
        theme: 'default',
        width: 1,
    },
    viewport: {
        horizontalDivs: 10,
        mainAxis: 'x',
        verticalDivs: 5,
    },
    yPadding: 1,
})
