/**
 * Presentations of recordings by setup in the EEG viewer.
 *
 * A study of another kind can open in the EEG viewer and be shown differently there, as a polysomnography is read by
 * the scoring epoch and over minutes. The module that knows such a study registers how it is presented, keyed by the
 * setup the study is built with, so the EEG module carries no other module's presentation and an edition without that
 * module offers none.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { settings } from './config'
import type { EegInterfaceSettings, SetupPresentation } from './types'

/**
 * Present a recording of `setup` by `presentation`, replacing any presentation registered for it before. A launch
 * configuration's `setupPresentations` is applied over the registered ones when the application starts.
 * @param setup - Name of the setup, such as `default:psg`.
 * @param presentation - How a recording of the setup is presented.
 */
export const registerSetupPresentation = (setup: string, presentation: SetupPresentation) => {
    settings.setupPresentations[setup] = presentation
}

/**
 * The presentation of a recording of `setup`, or null when it has none and is presented by the settings alone.
 * @param eegSettings - The EEG settings to read the presentations from.
 * @param setup - Name of the recording's setup.
 */
export const setupPresentation = (
    eegSettings: Pick<EegInterfaceSettings, 'setupPresentations'>,
    setup: string | null | undefined,
): SetupPresentation | null => {
    // Read by property only: the settings components hold are a proxy with no own keys, so an own-key test fails on
    // it. The map has no prototype, so a setup named after an object member finds nothing.
    if (!setup) {
        return null
    }
    return eegSettings.setupPresentations[setup] ?? null
}

/**
 * The filter values offered for `filter` to a recording of `setup`: its presentation's, or the settings' when the
 * presentation names none.
 * @param eegSettings - The EEG settings to read the values and presentations from.
 * @param setup - Name of the recording's setup.
 * @param filter - Which filter.
 */
export const presentedFilterValues = (
    eegSettings: Pick<EegInterfaceSettings, 'filters' | 'setupPresentations'>,
    setup: string | null | undefined,
    filter: 'highpass' | 'lowpass' | 'notch',
) => {
    return setupPresentation(eegSettings, setup)?.filters?.[filter] ?? eegSettings.filters[filter].availableValues
}

/**
 * Name of the montage a recording of `setup` opens on: its presentation's, or the `defaultMontage` setting.
 * @param eegSettings - The EEG settings to read the setting and presentations from.
 * @param setup - Name of the recording's setup.
 */
export const presentedMontage = (
    eegSettings: Pick<EegInterfaceSettings, 'defaultMontage' | 'setupPresentations'>,
    setup: string | null | undefined,
) => {
    return setupPresentation(eegSettings, setup)?.montage ?? eegSettings.defaultMontage
}

/**
 * The sensitivity settings of the unit in use for a recording of `setup`: the settings', with the presentation's
 * default and offered values over them where it gives the unit. The scale is always the settings'.
 * @param eegSettings - The EEG settings to read the sensitivity and presentations from.
 * @param setup - Name of the recording's setup.
 */
export const presentedSensitivity = (
    eegSettings: Pick<EegInterfaceSettings, 'sensitivity' | 'sensitivityUnit' | 'setupPresentations'>,
    setup: string | null | undefined,
) => {
    const configured = eegSettings.sensitivity[eegSettings.sensitivityUnit]
    const own = setupPresentation(eegSettings, setup)?.sensitivity?.[eegSettings.sensitivityUnit]
    return own
           ? { availableValues: own.availableValues, default: own.default, scale: configured.scale }
           : configured
}
