/**
 * Stereo-EEG interface module.
 *
 * A stereo-EEG recording keeps the `eeg` modality and opens in the EEG viewer, so this module has no viewer or controls
 * of its own: it holds the recording's settings and registers them with the EEG module as the presentation of the
 * recording's setup. An edition registers it together with the stereo-EEG importers, so an edition without them carries
 * no stereo-EEG presentation.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { registerSetupPresentation } from '#app/modules/eeg/presentations'
import { presentation, SEEG_SETUP } from './config'

/** Register the stereo-EEG presentation with the EEG module. Call before the application launches. */
export const registerSeegPresentation = () => {
    registerSetupPresentation(SEEG_SETUP, presentation)
}

export { presentation, SEEG_SETUP }
