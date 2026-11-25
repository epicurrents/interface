/**
 * Settings of the polysomnography module.
 *
 * A study is read by the 30-second scoring epoch and over the minutes an apnoea or a cycle of periodic limb movements
 * spans, so it opens on one epoch, is offered page lengths up to five minutes, and its time grid coarsens as the page
 * lengthens.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { SetupPresentation } from '#app/modules/eeg/types'

/** Name of the setup a polysomnography is built with. */
export const PSG_SETUP = 'default:psg'

/** How a polysomnography is presented in the EEG viewer. */
export const presentation: SetupPresentation = {
    // Major lines every second below 30 s per page, then every 5, 10, 20 and 30 s; a minor line at a fifth of that.
    gridSteps: [[30, 5], [90, 10], [180, 20], [300, 30]],
    timebase: { unit: 'secPerPage', value: 30 },
    timebases: { secPerPage: [10, 15, 20, 30, 60, 90, 120, 180, 300] },
}
