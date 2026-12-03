/**
 * Which signal selections an analysis window compares. A window shows a few channel selections side by side, and the
 * one it was opened on has to be among them even when more were made.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/** Most selections compared at once; more do not fit on the legend row and are hard to tell apart in a plot. */
export const MAX_COMPARE_SELECTIONS = 3

/**
 * Choose the selections to compare: the first `max` selections that have a channel, in the order they were made, with
 * the selection the window was opened on put in the last place when it would not otherwise be included.
 * @param selections - Every selection on the plot, global ones included.
 * @param openedIdx - Index into `selections` of the selection the window was opened on.
 * @param max - Most selections to compare.
 * @returns The selections to compare; an index into this list is what the window's tools take as the active one.
 */
export function chooseCompareSelections<T extends { channel: unknown }> (
    selections: T[],
    openedIdx: number,
    max = MAX_COMPARE_SELECTIONS,
): T[] {
    const chosen = selections.filter(s => s.channel).slice(0, max)
    const opened = selections[openedIdx]
    if (opened?.channel && !chosen.includes(opened)) {
        chosen[chosen.length - 1] = opened
    }
    return chosen
}

/**
 * The place of the opened selection among the compared ones, or 0 when it is not among them (a global selection).
 * @param selections - Every selection on the plot.
 * @param openedIdx - Index into `selections` of the selection the window was opened on.
 * @param compared - The selections compared, from {@link chooseCompareSelections}.
 */
export function openedCompareIndex (selections: readonly unknown[], openedIdx: number, compared: readonly unknown[]) {
    const opened = selections[openedIdx]
    return opened === undefined ? 0 : Math.max(0, compared.indexOf(opened))
}
