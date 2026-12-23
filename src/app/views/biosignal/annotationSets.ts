/**
 * Annotation sets as the interface offers them: the name a set goes by, and the reader's choice of the sets to show,
 * which carries from one recording of a dataset to the next.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { AnnotationSet, BiosignalResource } from '@epicurrents/core/types'
import { T } from '#i18n'

/** The visibility last chosen for each set, by dataset and set. */
const _choices = new Map<string, boolean>()

/** The key a set's choice is kept under. */
function _choiceKey (dataset: string, set: string) {
    return `${dataset}/${set}`
}

/**
 * Show and hide the sets of `resource` as the reader last chose in its dataset. A set in `applied` is left as it is
 * and every set seen is added to it, so a set changed since by other means keeps that change.
 * @param dataset - Id of the dataset the recording is in.
 * @param resource - The recording.
 * @param applied - Ids of the sets already given their choice on this recording.
 */
export function applyAnnotationSetChoices (
    dataset: string,
    resource: Pick<BiosignalResource, 'annotationSets' | 'setAnnotationSetVisible'>,
    applied: Set<string>,
) {
    for (const { id } of resource.annotationSets ?? []) {
        if (applied.has(id)) {
            continue
        }
        // Before the change, whose announcement leads back here.
        applied.add(id)
        const visible = _choices.get(_choiceKey(dataset, id))
        if (visible !== undefined) {
            resource.setAnnotationSetVisible(id, visible)
        }
    }
}

/**
 * The name a set is listed by.
 * @param set - The annotation set.
 */
export function annotationSetName (set: Pick<AnnotationSet, 'label'>) {
    return set.label || T('Recording annotations', 'AppMenubar')
}

/**
 * Keep the reader's choice of whether a set is shown.
 * @param dataset - Id of the dataset of the recording the choice was made on.
 * @param set - Id of the set.
 * @param visible - Whether the set is shown.
 */
export function chooseAnnotationSetVisible (dataset: string, set: string, visible: boolean) {
    _choices.set(_choiceKey(dataset, set), visible)
}

/** Forget every choice. For tests. */
export function resetAnnotationSetChoices () {
    _choices.clear()
}
