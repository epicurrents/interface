/**
 * Use instructions for the EEG module, shown on its tab of the instructions dialog.
 * @package    epicurrents/interface
 * @copyright  2027 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { InstructionsSection } from '#types/config'

export const instructions: InstructionsSection[] = [
    {
        title: 'Moving in the recording',
        paragraphs: [
            'The navigator below the signals shows the whole recording: the visible page in red, annotations as bars '
            + 'along the top and gaps in the data in gray.',
        ],
        items: [
            { keys: ['←', '→'], text: 'Move by one second. Hold the key down to keep moving.' },
            { keys: ['Page Up', 'Page Down', 'Shift+←', 'Shift+→'], text: 'Move by a page, at most 10 seconds.' },
            { term: 'Mouse wheel', text: 'Scroll down to move forward and up to move backward.' },
            { term: 'Double-click the navigator', text: 'Go to that point of the recording.' },
            { term: 'Click an event in the annotations sidebar', text: 'Go to that event.' },
            {
                term: 'Epochs',
                text: 'To browse in epochs of a fixed length, turn on epoch-based browsing and set the epoch length '
                      + 'in the EEG settings.',
            },
        ],
    },
    {
        title: 'Montages',
        items: [
            {
                keys: ['1', '2', '3', '4'],
                term: 'Montage menu',
                text: 'Selects how the channels are derived. The number keys select the first four montages.',
            },
            {
                keys: ['Shift+1–9'],
                term: 'Pinned montages',
                text: 'Your pinned montages from the first to the ninth, in the order you pinned them.',
            },
            {
                hotkey: 'montageRotate',
                icon: 'arrow-right-arrow-left',
                text: 'Switch back to the previous montage, to compare two montages.',
            },
            {
                icon: 'layer-group',
                term: 'Channel groups',
                text: 'Shows or hides parts of the montage, such as the chains of one side.',
            },
            {
                term: 'Your own montages',
                text: 'New montage and Edit montages in the Edit menu open the montage editor.',
            },
            {
                term: 'Bad electrodes',
                text: 'In an average reference montage, right-click the signal of an electrode to leave it out of the '
                      + 'average reference.',
            },
        ],
    },
    {
        title: 'Adjusting the signals',
        items: [
            {
                keys: ['Alt+↑', 'Alt+↓'],
                term: 'Sensitivity',
                text: 'Voltage per centimetre (µV/cm). A smaller value draws the signals larger.',
            },
            {
                term: 'Timebase',
                text: 'Centimetres per second, or a fixed number of seconds on a page. Calibrate the screen in the '
                      + 'general settings for the centimetres to be true.',
            },
            { term: 'Low', text: 'Low-frequency (high-pass) filter: removes frequencies below the value.' },
            { term: 'High', text: 'High-frequency (low-pass) filter: removes frequencies above the value.' },
            { hotkey: 'notch', term: 'Notch', text: 'Removes the interference of mains electricity.' },
            {
                term: 'Single channels',
                text: 'Right-click a channel name to change the settings of that channel. To change several at once, '
                      + 'click their names first and then right-click one of them.',
            },
            {
                term: 'Invert signal polarity',
                text: 'In the Display menu. Corrects a recording that was saved with its polarity reversed. To only '
                      + 'change which way the traces are drawn, use the polarity option in the EEG settings.',
            },
        ],
    },
    {
        title: 'Analysing a segment',
        paragraphs: [
            'Drag over a signal to select a segment. Hold Ctrl while dragging to select more segments, or Ctrl+click '
            + 'another channel to select the same time range there. Dragging with the right mouse button opens the '
            + 'analysis window straight away. Up to three segments can be compared at a time.',
        ],
        items: [
            {
                hotkey: 'fft',
                term: 'FFT',
                text: 'The frequency spectrum, the dominant rhythm and the power of each frequency band. Segments '
                      + 'shorter than a second give unreliable results.',
            },
            {
                hotkey: 'examine',
                term: 'Examine',
                text: 'A close-up of the segment. Click the signal to place markers and read the times and voltages '
                      + 'between them.',
            },
            {
                hotkey: 'topogram',
                term: 'Topogram',
                text: 'A map of the scalp voltage at the cursor. Double-click the signal to move the cursor. The map '
                      + 'needs a montage with a common reference, not a bipolar one.',
            },
            {
                hotkey: 'inspect',
                icon: 'magnifying-glass-waveform',
                term: 'Inspect tool',
                text: 'While it is on, every segment you select opens in the analysis window.',
            },
            {
                hotkey: 'survey',
                icon: 'magnifying-glass-chart',
                term: 'Channel survey',
                text: 'Drag across the signals to measure the amplitude and dominant frequency of every channel over '
                      + 'that time range. The Range / Page button measures the whole visible page instead.',
            },
            { keys: ['Esc'], text: 'Close the analysis window and turn the tool off.' },
        ],
    },
    {
        title: 'Annotations',
        items: [
            {
                hotkey: 'annotation',
                icon: 'message-middle',
                text: 'Open or close the annotations sidebar. With a segment selected, the key annotates it instead.',
            },
            {
                icon: 'highlighter',
                term: 'Annotate tool',
                text: 'Click the signal to mark a moment or drag to mark a time range. Hold Ctrl to mark several '
                      + 'places for the same annotation, and right-click to turn the tool off.',
            },
            {
                keys: ['A+0', 'A+1', 'A+2', 'A+3'],
                text: 'Press together to add an event, activation, comment or technical annotation over the '
                      + 'selection, or at the cursor if nothing is selected.',
            },
            { hotkey: 'repeat', text: 'Repeat the last saved annotation over the selection or at the cursor.' },
            { term: 'Right-click the signal', text: 'Add an annotation at that point.' },
            {
                term: 'Double-click an annotation',
                text: 'Edit it. A momentary annotation can also be dragged to another time.',
            },
            { term: 'Export', text: 'In the sidebar. Saves the annotations as a file.' },
            {
                term: 'Annotation sets',
                text: 'If the recording has annotations from several sources, choose the ones shown under '
                      + 'Annotations in the Display menu.',
            },
        ],
    },
    {
        title: 'Trends and report',
        items: [
            {
                term: 'Trends',
                text: 'Select Trends and then Display trend in the Display menu to show a summary of the whole '
                      + 'recording above the navigator, such as the amplitude-integrated EEG or a spectrogram.',
            },
            { hotkey: 'report', icon: 'file-lines', term: 'Report', text: 'Opens the report form in a window.' },
        ],
    },
]
