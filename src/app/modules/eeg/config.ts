/**
 * Expanded EEG module configuration for the interface part.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

import { safeObjectFrom } from '@epicurrents/core/util'
import type {
    BiosignalMontageGroupedTemplate,
    BiosignalMontageTemplate,
    CommonBiosignalSettings,
    SettingsColor,
    SettingsValue,
} from '@epicurrents/core/types'
import { EegRecording } from '@epicurrents/eeg-module'
import { instructions } from './instructions'
import { TREND_REGISTRY } from './trends'
import { type EegInterfaceSettings } from './types'
import type { InterfaceModuleSchema, InterfaceSettingsDropdownOption } from '#types/config'
import { getInputForSetting, getSettingForInput } from '#config'
import { T } from '#i18n'
import { getUserMontages } from '#store/userMontages'

/**
 * Shape of the module-side EEG settings as far as the montage-option resolver needs it.
 *
 * These come from `@epicurrents/eeg-module` and live on `RUNTIME.SETTINGS.modules.eeg`, which is a
 * *different* object from this interface module's own `settings`. {@link useContext} unions the two
 * behind a Proxy for components, so a component reading `SETTINGS` sees both — but code reaching
 * for the runtime object directly, as the resolver below must, sees only this half.
 */
type ModuleMontageSettings = {
    defaultMontages?: CommonBiosignalSettings['defaultMontages']
    defaultSetups?: string[]
    extraMontages?: { [setup: string]: (BiosignalMontageTemplate | BiosignalMontageGroupedTemplate)[] }
    skipDefaultSetups?: boolean
}

/**
 * Build the option list for the default-montage dropdown from every montage the deployment can
 * actually add to a recording: the per-setup default montages, the montage templates the EEG module
 * ships as extras, and any the host supplied through `extraMontages`.
 *
 * Options are keyed by montage *name* — the trailing segment of the `<setup>:<name>` identifier
 * that `EegViewer` matches `eeg.defaultMontage` against — and never by list position. The set of
 * extra montages a deployment ships changes between releases, and a stored preference has to keep
 * pointing at the same montage when it does.
 *
 * The user's own montages follow the shipped ones, by their whole `user:<id>` name.
 *
 * Setup-scoped montages are only offered for setups the deployment actually loads, and a montage
 * name is listed once even when several setups define it (the regex match is name-only, so a second
 * entry would be indistinguishable from the first).
 *
 * `extraMontages` is read from **both** settings objects. `applyConfiguration` files a host's extra
 * montages on this module's own `settings`, and only pushes selected keys across to the module
 * settings through `applyModuleSettings` — `extraMontages` is not one of them. Reading only the
 * runtime object leaves every montage a deployment injects out of this list, while the same
 * montages appear in the montage menu, which reads through the unioning Proxy.
 */
const montageOptions = (): InterfaceSettingsDropdownOption[] => {
    const moduleSettings = window.__EPICURRENTS__?.RUNTIME?.SETTINGS
        .modules.eeg as ModuleMontageSettings | undefined
    const options = [] as InterfaceSettingsDropdownOption[]
    const seen = new Set<string>()
    const add = (value: string, label: string) => {
        if (seen.has(value)) {
            return
        }
        seen.add(value)
        options.push({ label, value })
    }
    const setups = moduleSettings?.defaultSetups || []
    if (!moduleSettings?.skipDefaultSetups) {
        for (const setup of setups) {
            for (const [name, label] of moduleSettings?.defaultMontages?.[setup] || []) {
                add(name, label)
            }
        }
        for (const [setup, montages] of EegRecording.EXTRA_MONTAGES) {
            if (!setups.includes(setup)) {
                continue
            }
            for (const montage of montages) {
                add(montage.name, montage.label || montage.name)
            }
        }
    }
    const extraSources = [settings.extraMontages, moduleSettings?.extraMontages]
    for (const source of extraSources) {
        for (const montages of Object.values(source || {})) {
            for (const montage of montages) {
                add(montage.name, montage.label || montage.name)
            }
        }
    }
    // The user's own montages are matched by their whole name, which no shipped montage shares.
    for (const montage of getUserMontages()) {
        add(montage.template.name, `${montage.template.label} (${T('your montage', 'EegSettings')})`)
    }
    // The settings view can render before any module has published its montages; offering the
    // as-recorded montage alone is better than an empty dropdown that silently discards the
    // stored value.
    return options.length ? options : [{ label: 'As recorded', value: 'rec' }]
}

/**
 * Trend types the deployment offers, as trend registry keys in registry order: every registered
 * type unless `trends.enabled` names a subset.
 */
export const offeredTrends = (): string[] => {
    const enabled = settings.trends.enabled
    return Object.keys(TREND_REGISTRY).filter(key => !enabled || enabled.includes(key))
}

/**
 * Whether the deployment offers the trend type `key`.
 * @param key - Trend registry key, e.g. `spectrogram`.
 */
export const isTrendOffered = (key: string) => offeredTrends().includes(key)

/**
 * The trend to select when a recording opens: the configured default when it is offered, otherwise
 * the first offered type, or `null` when the deployment offers none.
 */
export const initialTrend = (): string | null => {
    const offered = offeredTrends()
    return offered.includes(settings.trends.defaultType) ? settings.trends.defaultType : offered[0] ?? null
}

/**
 * Build the option list for the default-trend dropdown from the offered trends, so the choice on
 * offer is exactly the set of trends that can be selected. Labels come from the registry rather
 * than being restated here — see the note on {@link TREND_REGISTRY}.
 */
const trendOptions = (): InterfaceSettingsDropdownOption[] =>
    offeredTrends().map(value => ({ label: TREND_REGISTRY[value].label, value }))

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
    module: 'eeg',
    controls: [
    ],
    instructions: {
        content: instructions,
        description: 'Viewing, measuring and annotating EEG recordings.',
        label: {
            full: 'Electroencephalography',
            short: 'EEG',
        },
    },
    settings: {
        description: 'Electroencephalography settings.',
        fields: [
            {
                text: 'Memory management',
                type: 'subtitle',
                info: 'Control how EEG resource memory is being managed.',
            },
            {
                component: 'settings-checkbox',
                setting: 'eeg.useMemoryManager',
                text: 'Use the application memory manager with EEG resources.',
                type: 'setting',
                memoryManager: true,
                reloadTooltip: 'Only applies to files opened after the setting is changed.',
                requiresReload: true,
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                setting: 'eeg.unloadOnClose',
                text: 'Unload cached signal data when EEG resources are closed.',
                type: 'setting',
                width: '5rem',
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
                setting: 'eeg.plotRenderer',
                text: 'How EEG traces are drawn.',
                type: 'setting',
                width: '60%',
            },
            {
                component: 'settings-number',
                setting: 'eeg.trace.width',
                min: 0.5,
                max: 5,
                step: 0.5,
                requires: {
                    setting: 'eeg.plotRenderer',
                    value: 'canvas',
                    otherwise: 1,
                    tooltip: 'Only the 2D canvas draws traces of another width than one pixel.',
                },
                text: 'Width of the EEG traces in pixels.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                setting: 'eeg.downsampleToPixels',
                text: 'Draw no more of a signal than the screen can show (faster on densely sampled views).',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                setting: 'eeg.displayPolarity',
                text: 'Invert EEG trace polarity.',
                type: 'setting',
                valueMap: [[1, false], [-1, true]],
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                setting: 'eeg.antialiasing',
                text: 'Apply antialiasing to EEG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Channel layout',
                type: 'subtitle',
                info: 'Vertical spacing of the EEG traces. Both values are measured in channel heights, the distance '
                      + 'between two adjacent channels of a group.',
            },
            {
                component: 'settings-number',
                setting: 'eeg.yPadding',
                min: 0,
                max: 2,
                step: 0.1,
                text: 'Top and bottom margins, from the edge of the view to the first and last channel.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.groupGap',
                min: 0,
                max: 1,
                step: 0.1,
                text: 'Extra space between channel groups (0 spaces groups like the channels within them).',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Montage options',
                type: 'subtitle',
                info: 'Montage options apply to the four universal montages; As recorded, Average '
                      + 'reference, Longutudina bipolar, and Transverse bipolar. Possible '
                      + 'setup-specific additional montages are not affected by these settings.',
            },
            {
                component: 'settings-dropdown',
                options: montageOptions,
                setting: 'eeg.defaultMontage',
                text: 'Default montage to use when opening a new recording.',
                type: 'setting',
                width: '50%',
            },
            {
                component: 'settings-dropdown',
                options: [
                    { label: 'Left side first', value: 'left' },
                    { label: 'Right side first', value: 'right' },
                ],
                setting: 'eeg.montageSideOrder',
                text: 'The side of the head whose channel groups a montage shows first.',
                type: 'setting',
                width: '50%',
            },
            {
                text: 'Navigator options',
                type: 'subtitle',
                info: 'Options for the navigator strip below the signal view.',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.navigator.relativeTime',
                text: 'Display time elapsed from the recording start instead of the time of day.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Channel survey options',
                type: 'subtitle',
                info: 'The channel survey shows the amplitude and dominant frequency of every channel beside the plot.',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.tools.surveyRange.openPageOnLoad',
                text: 'Open recordings with the channel survey measuring the visible page.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-dropdown',
                options: [
                    { label: 'No mark', value: 'off' },
                    { label: 'Below the limit', value: 'below' },
                    { label: 'At or below the limit', value: 'at-or-below' },
                    { label: 'At or above the limit', value: 'at-or-above' },
                    { label: 'Above the limit', value: 'above' },
                ],
                setting: 'eeg.tools.surveyRange.amplitudeMark',
                text: 'Amplitudes to show in bold, compared to the limit below.',
                type: 'setting',
                width: '50%',
            },
            {
                component: 'settings-number',
                setting: 'eeg.tools.surveyRange.amplitudeLimit',
                min: 0,
                max: 1000,
                step: 0.1,
                text: 'Amplitude limit in µV.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Trend options',
                type: 'subtitle',
                info: (
                    'The trend strip shows a derived summary of the recording below the signal view. '
                    + 'Only the selected trend is computed, so choosing one is also choosing what the '
                    + 'recording spends time calculating.'
                ),
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.trends.showStrip',
                text: 'Open the trend strip when a recording is opened.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-dropdown',
                options: trendOptions,
                setting: 'eeg.trends.defaultType',
                text: 'Trend to select when a recording is opened.',
                type: 'setting',
                width: '50%',
            },
            {
                text: 'Color options',
                type: 'subtitle',
                info: 'Select one of the color presets or adjust the color of different trace types.',
            },
            {
                component: 'settings-preset',
                presets: [
                    { setting: 'eeg.trace.colorSides', value: false },
                    { setting: 'eeg.trace.color.eeg', value: 'rgba(0,0,0,1)' },
                    { setting: 'eeg.trace.color.ekg', value: 'rgba(0,0,0,1)' },
                    { setting: 'eeg.trace.color.emg', value: 'rgba(0,0,0,1)' },
                    { setting: 'eeg.trace.color.eog', value: 'rgba(0,0,0,1)' },
                    { setting: 'eeg.trace.color.res', value: 'rgba(0,0,0,1)' },
                ],
                text: 'All traces black.',
                type: 'preset',
            },
            {
                component: 'settings-preset',
                presets: [
                    { setting: 'eeg.trace.colorSides', value: false },
                    { setting: 'eeg.trace.color.eeg', value: 'rgba(0,0,0,1)' },
                    { setting: 'eeg.trace.color.ekg', value: 'rgba(200,0,0,1)' },
                    { setting: 'eeg.trace.color.emg', value: 'rgba(80,0,0,1)' },
                    { setting: 'eeg.trace.color.eog', value: 'rgba(0,0,200,1)' },
                    { setting: 'eeg.trace.color.res', value: 'rgba(0,200,0,1)' },
                ],
                text: 'EEG traces black, polygraphic traces colored.',
                type: 'preset',
            },
            {
                component: 'settings-preset',
                presets: [
                    { setting: 'eeg.trace.colorSides', value: true },
                    { setting: 'eeg.trace.color.dex', value: 'rgba(0,0,120,1)' },
                    { setting: 'eeg.trace.color.mid', value: 'rgba(0,120,0,1)' },
                    { setting: 'eeg.trace.color.sin', value: 'rgba(120,0,0,1)' },
                ],
                text: 'Left side red, right side blue, midline green.',
                type: 'preset',
            },
            {
                component: 'settings-preset',
                presets: [
                    { setting: 'eeg.trace.colorSides', value: true },
                    { setting: 'eeg.trace.color.dex', value: 'rgba(120,0,0,1)' },
                    { setting: 'eeg.trace.color.mid', value: 'rgba(0,120,0,1)' },
                    { setting: 'eeg.trace.color.sin', value: 'rgba(0,0,120,1)' },
                ],
                text: 'Left side blue, right side red, midline green.',
                type: 'preset',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.eeg',
                text: 'Default color of the EEG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.ekg',
                text: 'Default color of the EKG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.eog',
                text: 'Default color of the EOG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.trace.colorSides',
                text: 'Use different colors based on channel laterality.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.sin',
                text: 'Color of the left side EEG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.dex',
                text: 'Color of the right side EEG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.trace.color.mid',
                text: 'Color of the midline EEG traces.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Grid options',
                type: 'subtitle',
                info: 'Change the properties of the background grid.',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.grid.major.show',
                text: 'Display major grid lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.grid.major.width',
                min: 1,
                max: 5,
                text: 'Width of the major grid in pixels.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.grid.major.color',
                text: 'Color of the major grid lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.grid.minor.show',
                text: 'Display minor grid lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.grid.minor.width',
                min: 1,
                max: 5,
                text: 'Width of the minor grid in pixels.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.grid.minor.color',
                text: 'Color of the minor grid lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Channel isoelectric lines',
                type: 'subtitle',
                info: 'Change the properties of the isoelectric line for signal channels.',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.isoelLine.show',
                text: 'Display channel isoelectric lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.isoelLine.width',
                min: 1,
                max: 5,
                text: 'Width of the isoelectric lines in pixels.',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.isoelLine.color',
                text: 'Color of the isoelectric lines.',
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Epoch mode options',
                type: 'subtitle',
                info: 'Options to control epoch-based data browsing.',
            },
            // Not adding these to the _userDefinable object will prevent them from being saved in the cookie.
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.epochMode.enabled',
                text: 'Use epoch-based data browsing (requires setting an epoch length).',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.epochMode.onlyFullEpochs',
                text: 'Only display full epochs (hide possible partial last epoch).',
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.epochMode.epochLength',
                text: 'Length of a single epoch in seconds (set to zero to disable).',
                min: 0,
                max: 60,
                zeroMeansOff: true,
                type: 'setting',
                width: '5rem',
            },
            {
                component: 'settings-dropdown',
                options: [
                    { label: 'Show only the epoch', value: 'full' },
                    { label: 'Center the epoch with faded context', value: 'centered' },
                ],
                setting: 'eeg.epochMode.display',
                text: 'How to display the current epoch on the page.',
                type: 'setting',
                width: '60%',
            },
            {
                component: 'settings-number',
                setting: 'eeg.epochMode.contextEpochs',
                text: 'Number of faded epochs shown on each side of a centered epoch.',
                min: 1,
                max: 5,
                type: 'setting',
                width: '5rem',
            },
            {
                text: 'Voltage field topogram',
                type: 'subtitle',
                info: 'Options for the scalp voltage field map.',
            },
            {
                component: 'settings-checkbox',
                height: '2.5rem',
                setting: 'eeg.topogram.colorbar',
                text: 'Display a colour scale with the voltage limit next to the topogram.',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.topogram.contours',
                min: 0,
                max: 10,
                text: 'Number of field contour levels either side of zero (0 draws none).',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.topogram.scale',
                min: 0,
                max: 999,
                text: 'Fixed voltage scale in µV (0 scales each frame to its own maximum).',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-number',
                setting: 'eeg.topogram.intensity',
                min: 0,
                max: 100,
                text: 'Colour saturation of the mid range, 0 (linear) to 100 (most saturated).',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.topogram.colors.negative',
                text: 'Color of the most negative field values.',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.topogram.colors.neutral',
                text: 'Color of a zero field value (keep this neutral).',
                type: 'setting',
                width: '5.5rem',
            },
            {
                component: 'settings-colorpicker',
                setting: 'eeg.topogram.colors.positive',
                text: 'Color of the most positive field values.',
                type: 'setting',
                width: '5.5rem',
            },
        ],
        label: {
            full: 'Electroencephalography',
            short: 'EEG',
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

export const settings: EegInterfaceSettings = safeObjectFrom({
    _userDefinable: {
        'antialiasing': Boolean,
        'annotations.saveToDataset': Boolean,
        'channelSpacing': Number,
        'defaultMontage': String,
        'displayPolarity': Number,
        'downsampleToPixels': Boolean,
        'epochMode.contextEpochs': Number,
        'epochMode.display': String,
        'epochMode.enabled': Boolean,
        'epochMode.epochLength': Number,
        'epochMode.onlyFullEpochs': Boolean,
        'plotRenderer': String,
        'trace.width': Number,
        'trends.aeeg.derivationColors': Object,
        'trends.aeeg.displayMode': String,
        'trends.amplitude.epochLength': Number,
        'trends.amplitude.epochStep': Number,
        'trends.defaultType': String,
        'trends.pdbsi.markCrossing': Boolean,
        'trends.pdbsi.showFill': Boolean,
        'trends.pdbsi.showThreshold': Boolean,
        'trends.pdbsi.threshold': Number,
        'trends.ratio.displayMode': String,
        'trends.ratio.markCrossing': Boolean,
        'trends.ratio.mirrorMode': Boolean,
        'trends.ratio.showFill': Boolean,
        'trends.ratio.showThreshold': Boolean,
        'trends.ratio.threshold': Number,
        'trends.showStrip': Boolean,
        'trends.spectrogram.averageReference': Boolean,
        'trends.spectrogram.epochLength': Number,
        'trends.spectrogram.epochStep': Number,
        'trends.spectrogram.mode': String,
        'trends.spectrogram.relativeToBackground': Boolean,
        'filters.highpass.default': Number,
        'filters.lowpass.default': Number,
        'filters.notch.default': Number,
        'grid.major.color': String,
        'grid.major.show': Boolean,
        'grid.major.width': Number,
        'grid.minor.color': String,
        'grid.minor.show': Boolean,
        'grid.minor.width': Number,
        'groupGap': Number,
        'isoelLine.color': String,
        'isoelLine.show': Boolean,
        'isoelLine.width': Number,
        'navigator.relativeTime': Boolean,
        'trace.color.eeg': String,
        'trace.color.dex': String,
        'trace.color.mid': String,
        'trace.color.sin': String,
        'trace.color.ekg': String,
        'trace.color.eog': String,
        'trace.colorSides': Boolean,
        'tools.surveyRange.amplitudeLimit': Number,
        'tools.surveyRange.amplitudeMark': String,
        'tools.surveyRange.amplitudeMode': String,
        'tools.surveyRange.openPageOnLoad': Boolean,
        'topogram.colorbar': Boolean,
        'topogram.colors.negative': String,
        'topogram.colors.neutral': String,
        'topogram.colors.positive': String,
        'topogram.contours': Number,
        'topogram.intensity': Number,
        'topogram.scale': Number,
        'useMemoryManager': Boolean,
        'unloadOnClose': Boolean,
        'yPadding': Number,
    },
    annotations: {
        classes: {
            default: {
                codes: {},
                color: [0, 0.5, 1, 0.75] as SettingsColor,
                label: 'Event',
                name: 'event',
                quickCode: 0,
            },
            activation: {
                codes: {},
                color: [0, 0.75, 0, 0.75] as SettingsColor,
                label: 'Activation',
                name: 'activation',
                quickCode: 1,
            },
            comment: {
                codes: {},
                color: [0.5, 0.25, 1, 0.75] as SettingsColor,
                label: 'Comment',
                name: 'comment',
                quickCode: 2,
            },
            technical: {
                codes: {},
                color: [0.4, 0.4, 0.4, 0.75] as SettingsColor,
                label: 'Technical',
                name: 'technical',
                quickCode: 3,
            },
        },
        color: [0, 0.5, 1, 0.75] as SettingsColor,
        containWithinRecording: true,
        offerSubmit: false,
        saveToDataset: false,
        typeColors: {
            'act_ec': [0.25, 0.5, 0.25, 0.75] as SettingsColor,
            'act_eo': [0.25, 0.5, 0.25, 0.75] as SettingsColor,
            'act_hv': [0.6, 0, 0.4, 0.75] as SettingsColor,
            'act_phv': [0.4, 0.2, 0.4, 0.75] as SettingsColor,
            'act_ps': [0.5, 0.5, 0, 0.75] as SettingsColor,
        },
        width: 1,
    },
    antialiasing: false,
    border: {
        bottom: {
            color: [0.8, 0.8, 0.8, 1] as SettingsColor,
            style: 'solid',
            width: 2,
        },
        left: {
            color: [0.8, 0.8, 0.8, 1] as SettingsColor,
            style: 'solid',
            width: 2,
        },
    },
    channelSpacing: 1,
    compatibleView: 'biosignal',
    continuousBrowseDelay: 500,
    continuousBrowseInterval: 100,
    controlsBarHeight: '2.5rem',
    cursor: {
        active: {
            color: [0, 0, 1, 0.4] as SettingsColor,
            width: 3,
        },
        main: {
            color: [0.5, 0, 0, 0.4] as SettingsColor,
            width: 3,
        },
    },
    cursorEvents: {
        codes: {
            hed: ['Epileptic-seizure', 'Electroencephalographic-seizure'],
        },
    },
    defaultMontage: 'rec',
    displayPolarity: -1,
    downsampleLimit: 250,
    downsampleToPixels: false,
    epochMode: {
        contextEpochs: 1,
        display: 'full',
        enabled: false,
        epochLength: 0,
        onlyFullEpochs: false,
    },
    cascadeMontages: {},
    extraMontages: {},
    extraSetups: [],
    filters: {
        highpass: {
            availableValues: [0, 0.1, 0.3, 0.5, 0.7, 1, 1.5, 2, 2.5, 3, 4, 5],
            default: 0.3,
        },
        lowpass: {
            availableValues: [0, 10, 15, 20, 25, 30, 35, 40, 50, 60, 70, 100],
            default: 70,
        },
        notch: {
            availableValues: [0, 50, 60],
            default: 0,
        },
    },
    grid: {
        major: {
            show: true,
            color: [0, 0, 0, 0.25] as SettingsColor,
            style: 'solid',
            width: 2,
        },
        minor: {
            show: true,
            color: [0, 0, 0, 0.15] as SettingsColor,
            style: 'solid',
            width: 1,
        },
        intersections: {
            show: true,
            color: [0, 0, 0, 0.1] as SettingsColor,
            style: 'solid',
            width: 1,
        },
    },
    groupGap: 0.5,
    highlights: {
        showCollars: true,
    },
    hotkeys: {
        annotation: {
            code: 'KeyA',
            key: 'a',
            modKey: false,
        },
        examine: {
            code: 'KeyE',
            key: 'e',
            modKey: false,
        },
        fft: {
            code: 'KeyF',
            key: 'f',
            modKey: false,
        },
        inspect: {
            code: 'KeyI',
            key: 'i',
            modKey: false,
        },
        montage1: {
            code: 'Digit1',
            key: '1',
            modKey: false,
        },
        montage2: {
            code: 'Digit2',
            key: '2',
            modKey: false,
        },
        montage3: {
            code: 'Digit3',
            key: '3',
            modKey: false,
        },
        montage4: {
            code: 'Digit4',
            key: '4',
            modKey: false,
        },
        montageRotate: {
            code: 'Digit0',
            key: '0',
            modKey: false,
        },
        notch: {
            code: 'KeyN',
            key: 'n',
            modKey: false,
        },
        repeat: {
            code: 'KeyA',
            key: 'A',
            modKey: false,
            shift: true,
        },
        report: {
            code: 'KeyR',
            key: 'r',
            modKey: false,
        },
        survey: {
            code: 'KeyS',
            key: 's',
            modKey: false,
        },
        topogram: {
            code: 'KeyT',
            key: 't',
            modKey: false,
        },
        // Shift is a reserved key, which is never held as a modifier key, so `shift` is what requires it here.
        userMontage1: {
            code: 'Digit1',
            key: '1',
            modKey: false,
            shift: true,
        },
        userMontage2: {
            code: 'Digit2',
            key: '2',
            modKey: false,
            shift: true,
        },
        userMontage3: {
            code: 'Digit3',
            key: '3',
            modKey: false,
            shift: true,
        },
        userMontage4: {
            code: 'Digit4',
            key: '4',
            modKey: false,
            shift: true,
        },
        userMontage5: {
            code: 'Digit5',
            key: '5',
            modKey: false,
            shift: true,
        },
        userMontage6: {
            code: 'Digit6',
            key: '6',
            modKey: false,
            shift: true,
        },
        userMontage7: {
            code: 'Digit7',
            key: '7',
            modKey: false,
            shift: true,
        },
        userMontage8: {
            code: 'Digit8',
            key: '8',
            modKey: false,
            shift: true,
        },
        userMontage9: {
            code: 'Digit9',
            key: '9',
            modKey: false,
            shift: true,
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
    minSignalSelection: 0.2,
    navigator: {
        annotationColor: [0, 0, 1, 0.5] as SettingsColor,
        borderColor: [0, 0, 0, 0.2] as SettingsColor,
        cachedColor: [0, 0.75, 0, 0.5] as SettingsColor,
        interruptionColor: [0, 0, 0, 0.1] as SettingsColor,
        loadedColor: [0, 0.35, 0, 0.5] as SettingsColor,
        loadingColor: [0.05, 0.20, 0.05, 0.5] as SettingsColor,
        offLimitsColor: [0, 0, 0, 0.15] as SettingsColor,
        relativeTime: true,
        theme: 'default',
        tickColor: [0, 0, 0, 0.2] as SettingsColor,
        viewBoxColor: [1, 0.2, 0.2, 0.25] as SettingsColor,
    },
    notchDefaultFrequency: 50,
    pageLength: 10,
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
        uVperCm: {
            availableValues: [10, 20, 30, 50, 70, 100, 125, 150, 175, 200, 250, 300, 400, 500, 1000, 2000, 5000],
            default: 100,
            // We need to convert from sensitivity uV into base unit V, so apply a scale of 10^-6.
            scale: 1e-6,
        },
    },
    sensitivityUnit: 'uVperCm',
    // Filled by the modules that present a setup of their own, through `registerSetupPresentation`. Without a
    // prototype, so a setup named after an object member is not found in it.
    setupPresentations: Object.create(null),
    timebase: {
        secPerPage: {
            availableValues: [5, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 35, 40, 45, 50, 55, 60],
            default: 10,
            label: 'Seconds/page',
            unit: 's/pg',
        },
        cmPerSec: {
            availableValues: [3],
            default: 3,
            label: 'cm/second',
            unit: 'cm/s',
        },
    },
    timebaseUnit: 'cmPerSec',
    timeline: {
        labelSpacing: 2,
    },
    topogram: {
        colorbar: true,
        // The poles stay separable under protanopia and deuteranopia (OKLab dE 25 between them), and there is no hue
        // at the midpoint. Changing either of those undoes the reason these particular values were chosen. They are
        // dark enough (OKLab L 0.44 and 0.48) that a maximum reads as intense on the full-field scale; lighter poles
        // cap how strong any value can look, however the scale is set.
        colors: {
            negative: [0.082, 0.278, 0.714, 1] as SettingsColor,
            neutral: [0.941, 0.937, 0.925, 1] as SettingsColor,
            positive: [0.694, 0.0, 0.075, 1] as SettingsColor,
        },
        contours: 5,
        // 0 maps to a ramp gamma of 1, i.e. colour proportional to voltage. Anything higher exaggerates the mid range
        // and so exaggerates how far a spike appears to spread, which is what the reader is usually judging.
        intensity: 0,
        scale: 0,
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
        surveyRange: {
            amplitudeLimit: 50,
            amplitudeMark: 'off',
            amplitudeMode: 'peak-to-peak',
            color: [0.2, 0.5, 0.9, 0.12] as SettingsColor,
            maxFrequency: 30,
            minFrequency: 0.5,
            openPageOnLoad: false,
        },
    },
    trace: {
        color: {
            eeg: [0, 0, 0, 1] as SettingsColor,
                sin: [0.5, 0, 0, 1] as SettingsColor,
                dex: [0, 0, 0.5, 1] as SettingsColor,
                mid: [0, 0.5, 0, 1] as SettingsColor,
            ekg: [0.75, 0, 0, 1] as SettingsColor,
            emg: [0.3, 0, 0, 1] as SettingsColor,
            eog: [0, 0, 0.75, 1] as SettingsColor,
            res: [0, 0.8, 0, 1] as SettingsColor,
            act: [0.1, 0.1, 0.1, 1] as SettingsColor,
            meta: [0, 0, 0, 0] as SettingsColor, // Hide meta channel signal as failsafe
            default: [0.2, 0.2, 0.2, 1] as SettingsColor,
        },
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
    trends: {
        /**
         * Trend type selected when a recording is opened, as a key of the trend registry. Only the
         * selected trend is ever computed, so this decides what a deployment pays for as well as
         * what it shows first.
         */
        defaultType: 'aeeg',
        /** Trend types the deployment offers; `null` offers every registered type. */
        enabled: null as string[] | null,
        /**
         * Open the trend strip with the recording rather than waiting to be asked. Opening the
         * strip is also what triggers the selected trend's computation.
         */
        showStrip: false,
        aeeg: {
            // Standard hemispheric derivation colours. Left and right automatically inherit
            // from trace.color.sin/dex — these entries allow per-deployment overrides and
            // provide colours for any custom derivation ids not mapped to a hemisphere.
            derivationColors: {} as { [id: string]: SettingsColor },
            displayMode: 'separate' as 'separate' | 'superimposed',
        },
        // Ratio + pdBSI display-only settings. Math knobs (epochLength, bands,
        // averageReference, …) live in `CommonBiosignalSettings.trends.{ratio,pdbsi}`.
        ratio: {
            displayMode: 'separate' as 'separate' | 'superimposed',
            markCrossing: true,
            mirrorMode: false,
            showFill: true,
            showThreshold: true,
            threshold: 0.26,    // TAR published cutoff (van Stigt 2023)
        },
        pdbsi: {
            markCrossing: true,
            showFill: true,
            showThreshold: true,
            threshold: 0.52,    // ELECTRA-STROKE delta-band cutoff
        },
        // Spectrogram display-only settings. Math knobs live in `CommonBiosignalSettings.trends.spectrogram`.
        spectrogram: {
            mode: 'proportion' as 'power' | 'proportion',    // proportion is faster to draw and a better default
            relativeToBackground: false,   // weighted by frequency unless a deployment asks for the fitted background
        },
    },
    yPadding: 1,
})
