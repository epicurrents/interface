/**
 * General use instructions, shown on the first tab of the instructions dialog.
 * @package    epicurrents/interface
 * @copyright  2027 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { InstructionsSection } from '#types/config'

export const instructions: InstructionsSection[] = [
    {
        title: 'Opening recordings',
        paragraphs: [
            'Open files from the File menu. It has a section for each type of study, and the formats that can be opened '
            + 'are listed under it.',
        ],
        items: [
            { term: 'From file', text: 'Opens a single file from your computer.' },
            { term: 'From folder', text: 'Opens every file of that format in the folder you select.' },
            { term: 'From URL', text: 'Opens a file from a web address, which must point to the file itself.' },
            {
                term: 'Add a connector',
                text: 'Connects to a WebDAV server, so that you can open the files stored there.',
            },
        ],
    },
    {
        title: 'Finding your way around',
        paragraphs: [
            'Opened recordings are collected into datasets. The dataset navigator on the left lists the recordings of '
            + 'the active dataset; click one to view it.',
            'The controls bar above the recording holds the tools for the type of study that is open. Hold the pointer '
            + 'over a button to see what it does.',
        ],
        items: [
            { icon: 'bars', keys: ['`'], text: 'Show or hide the dataset navigator.' },
            { icon: 'chevron-down', keys: ['Alt+`'], text: 'Open the next recording in the dataset.' },
            { icon: 'chevron-up', keys: ['Alt+Shift+`'], text: 'Open the previous recording in the dataset.' },
            { term: 'Display menu', text: 'Shows or hides the controls, the navigator and the footer.' },
            {
                icon: 'ellipsis',
                term: 'Options menu',
                text: 'At the right end of the menu bar. Expands the viewer to leave more room for the recording, or '
                      + 'shows it in full screen.',
            },
        ],
    },
    {
        title: 'Preferences',
        paragraphs: [
            'Select User preferences in the Settings menu. General settings are on the first tab, and the types of '
            + 'study that have settings of their own each have a tab after it.',
            'Most settings take effect immediately. The ones marked with an orange arrow need the page to be reloaded, '
            + 'which you are offered when you close the settings. Reloading closes the recordings you have open, and '
            + 'files from your computer have to be opened again.',
        ],
    },
    {
        title: 'Saving settings',
        paragraphs: [
            'Changed settings last until you close the browser tab. To keep them for the next time, turn on "Use a '
            + 'cookie to store my settings locally" in the general settings. They are then saved in this browser on '
            + 'this device, and turning the option off removes them.',
        ],
    },
    {
        title: 'Screen calibration',
        paragraphs: [
            'Signals are drawn to a physical scale, such as 3 cm per second, but a web page cannot know the size of '
            + 'your screen. Calibrate it once for each screen you use: in the general settings, drag the right end of '
            + 'the ruler until the ruler is 10 cm long, measured on the screen. If you know the pixel density of the '
            + 'screen, you can type it in the PPI field instead.',
        ],
    },
    {
        title: 'Keyboard shortcuts',
        paragraphs: [
            'The shortcuts of each type of study are listed on its own tab. They work while the viewer has the '
            + 'keyboard focus, so click the recording first if a shortcut does nothing, and they are ignored while you '
            + 'are typing in a field.',
            'With "Require the alt or opt key to trigger hotkey actions" turned on in the general settings, letter and '
            + 'number shortcuts only work while you hold Alt (Opt on a Mac), which prevents pressing them by accident.',
        ],
    },
    {
        title: 'More help',
        paragraphs: [
            'Online manual in the Help menu opens the full documentation in a new tab.',
        ],
    },
]
