/**
 * Which annotation events the EEG viewer announces under its main cursor.
 *
 * The viewer's `cursorEvents.codes` setting names, per code standard, the codes that count. A HED code is a short-form
 * HED-SCORE string, so it counts when any of its tags is a listed term or lies below one: `Focal-onset-epileptic-
 * seizure` counts under `Epileptic-seizure`. The term hierarchy comes from the HED-SCORE index, which is loaded on
 * demand; until it is, a tag counts only when it is itself listed. Any other standard is matched on its value as is.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { BiosignalAnnotationEvent } from '@epicurrents/core/types'
import { HED_STANDARD } from '@epicurrents/eeg-module'
import type { HedScoreTermIndex } from '@epicurrents/eeg-module/types'
import type { CursorEventMatcher } from '#app/views/biosignal/cursorEvents'

/** The deepest a term hierarchy is followed, so an index with a cycle cannot hang the matcher. */
const MAX_DEPTH = 64

/**
 * The tag names of a short-form HED string, with values and groups taken off: `(Focal-onset-epileptic-seizure,
 * Finding-amplitude/100 uV)` gives `Focal-onset-epileptic-seizure` and `Finding-amplitude`.
 * @param value - HED string.
 */
export function hedTags (value: number | string) {
    return String(value)
        .split(/[(),]/)
        .map(tag => tag.split('/')[0].trim())
        .filter(tag => tag.length)
}

/**
 * Whether `tag` is one of `terms` or lies below one of them in `index`.
 * @param tag - HED tag name.
 * @param terms - The terms that count.
 * @param index - The HED-SCORE index, or null before it is loaded.
 */
function countsUnder (tag: string, terms: Set<string>, index: HedScoreTermIndex | null) {
    let name: string | null = tag
    for (let depth = 0; name && depth < MAX_DEPTH; depth++) {
        if (terms.has(name)) {
            return true
        }
        name = index?.getTerm(name)?.parent ?? null
    }
    return false
}

/**
 * The matcher for the codes the settings name, or null when they name none.
 * @param codes - The `cursorEvents.codes` setting: the codes that count, by standard.
 * @param index - The HED-SCORE index, or null before it is loaded.
 */
export function cursorEventMatcher (
    codes: Record<string, string[]> | undefined,
    index: HedScoreTermIndex | null,
): CursorEventMatcher | null {
    const listed = Object.entries(codes ?? {})
        .filter(([, terms]) => Array.isArray(terms) && terms.length)
        .map(([standard, terms]) => [standard, new Set(terms)] as const)
    if (!listed.length) {
        return null
    }
    return (event: BiosignalAnnotationEvent) => listed.some(([standard, terms]) => {
        const value = event.codes?.[standard]
        if (value === undefined || value === null || value === '') {
            return false
        }
        if (standard === HED_STANDARD) {
            return hedTags(value).some(tag => countsUnder(tag, terms, index))
        }
        return terms.has(String(value))
    })
}

/** Whether the settings name any HED code, which is when the matcher needs the HED-SCORE index. */
export function needsHedIndex (codes: Record<string, string[]> | undefined) {
    return !!codes?.[HED_STANDARD]?.length
}
