/**
 * Polysomnography interface module.
 *
 * A sleep study keeps the `eeg` modality and opens in the EEG viewer, so this module has no viewer or controls of its
 * own: it holds the study's settings and registers them with the EEG module as the presentation of the study's setup.
 * An edition registers it together with the polysomnography importers, so an edition without them carries no
 * polysomnography presentation. The study's own interface (the hypnogram, scoring by the epoch) is planned in the
 * interface ROADMAP.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { registerSetupPresentation } from '#app/modules/eeg/presentations'
import { presentation, PSG_SETUP } from './config'

/** Register the polysomnography presentation with the EEG module. Call before the application launches. */
export const registerPsgPresentation = () => {
    registerSetupPresentation(PSG_SETUP, presentation)
}

export { presentation, PSG_SETUP }
