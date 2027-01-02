/**
 * Use instructions for the accelerometry module, shown on its tab of the instructions dialog.
 * @package    epicurrents/interface
 * @copyright  2027 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { InstructionsSection } from '#types/config'

export const instructions: InstructionsSection[] = [
    {
        title: 'Reading the view',
        paragraphs: [
            'Each sensor is shown as its X, Y and Z axes. A sensor with all three also has a magnitude channel, marked '
            + '|a|, which is the strength of the acceleration regardless of its direction.',
            'Gravity adds a constant offset to the axes. The 0.5 Hz high-pass filter that is on by default removes it, '
            + 'so the traces show movement. Turn the filter off to see the absolute values.',
        ],
    },
    {
        title: 'Moving in the recording',
        paragraphs: [
            'The navigator below the signals shows the whole recording, with the visible page in red.',
        ],
        items: [
            { keys: ['←', '→'], text: 'Move by one second. Hold the key down to keep moving.' },
            { keys: ['Page Up', 'Page Down', 'Shift+←', 'Shift+→'], text: 'Move by a page.' },
            { term: 'Mouse wheel', text: 'Scroll down to move forward and up to move backward.' },
            { term: 'Double-click the navigator', text: 'Go to that point of the recording.' },
            { term: 'Click an event in the annotations sidebar', text: 'Go to that event.' },
        ],
    },
    {
        title: 'Adjusting the signals',
        items: [
            { term: 'Montage', text: 'Selects the channels shown. Raw signals shows them as they are in the file.' },
            {
                term: 'Sensitivity',
                keys: ['Alt+↑', 'Alt+↓'],
                text: 'Acceleration per centimetre (m/s²/cm). A smaller value draws the signals larger.',
            },
            { term: 'Timebase', text: 'The number of seconds shown on a page.' },
            { term: 'Low', text: 'Low-frequency (high-pass) filter: removes frequencies below the value.' },
            { term: 'High', text: 'High-frequency (low-pass) filter: removes frequencies above the value.' },
            {
                term: 'Single channels',
                text: 'Right-click a channel name to change the sensitivity, polarity or filters of that channel. To '
                      + 'change several at once, click their names first and then right-click one of them.',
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
                text: 'The frequency spectrum up to 20 Hz, with the strongest peaks listed. Use it to read the '
                      + 'frequency of a tremor.',
            },
            {
                term: 'Sound',
                text: 'Below the spectrum. Plays the segment as a tone sped up into the hearing range: a steady '
                      + 'tremor sounds like a clean tone and an irregular one like a dissonant cluster.',
            },
            {
                hotkey: 'examine',
                term: 'Examine',
                text: 'A close-up of the segment. Click the signal to place markers and read the times and amplitudes '
                      + 'between them.',
            },
            {
                hotkey: 'inspect',
                icon: 'search',
                term: 'Inspect tool',
                text: 'While it is on, every segment you select opens in the analysis window.',
            },
            { keys: ['Esc'], text: 'Close the analysis window and turn the tool off.' },
        ],
    },
    {
        title: 'Annotations',
        paragraphs: [
            'Annotations can be added when a montage is active, not while viewing raw signals.',
        ],
        items: [
            {
                hotkey: 'annotation',
                icon: 'message-middle',
                text: 'Open or close the annotations sidebar. With a segment selected, the key annotates it instead.',
            },
            {
                keys: ['A+0'],
                text: 'Press together to add an event over the selection, or at the cursor if nothing is selected.',
            },
            { term: 'Right-click the signal', text: 'Add an annotation at that point.' },
            { term: 'Double-click an annotation', text: 'Edit it.' },
            { term: 'Export', text: 'In the sidebar. Saves the annotations as a file.' },
        ],
    },
    {
        title: 'Video and sound',
        items: [
            { icon: 'video', term: 'Video', text: 'Shows the video of the recording, if it has one.' },
            {
                icon: 'play',
                term: 'Play / pause',
                text: 'Plays the video while it is open. Without a video it plays the movement as sound from the '
                      + 'cursor, if synthesised sound is turned on in the Accelerometry settings.',
            },
            { icon: 'backward-fast', term: 'Rewind', text: 'Returns the video or the sound to the start.' },
        ],
    },
]
