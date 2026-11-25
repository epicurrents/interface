/**
 * Settings of the stereo-EEG module.
 *
 * Intracranial contacts record several times the amplitude scalp electrodes do and are read in bipolar
 * derivations along each shaft, with fast activity a reason to open the low-pass filter well past the scalp
 * range. A recording therefore opens on the bipolar montage at 500 µV/cm and is offered low-pass values up to
 * 300 Hz; its default filters are the recording's own.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { SetupPresentation } from '#app/modules/eeg/types'

/** Name of the setup a stereo-EEG recording is built with. */
export const SEEG_SETUP = 'default:seeg'

/** How a stereo-EEG recording is presented in the EEG viewer. */
export const presentation: SetupPresentation = {
    filters: {
        lowpass: [0, 10, 15, 20, 25, 30, 35, 40, 50, 60, 70, 100, 150, 200, 300],
    },
    montage: 'bipolar',
    sensitivity: {
        uVperCm: {
            availableValues: [100, 200, 300, 500, 1000, 2000, 5000],
            default: 500,
        },
    },
}
