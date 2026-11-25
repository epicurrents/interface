/**
 * Which host frames a radiology viewer page: the radiology view or a side pane beside a recording.
 *
 * One radiology viewer runs at a time, because a viewer page holds a study's images in memory and a second frame of
 * the same study would hold them twice. A host claims the frame when it is shown with a study, and the host that held
 * it drops its frame, keeping only what it needs to frame the page again when it is shown next.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { shallowRef } from 'vue'

/** Id of the host that frames a viewer page, or null when none does. */
const holder = shallowRef<string | null>(null)

/**
 * Make `host` the one that frames a viewer page; any other host drops its frame.
 * @param host - Id of the claiming host, unique per component instance.
 */
export const claimFrame = (host: string) => {
    holder.value = host
}

/**
 * Whether `host` frames a viewer page. Reactive, so a component reading it in a render or a computed follows a claim.
 * @param host - Id of the host.
 */
export const holdsFrame = (host: string) => holder.value === host

/**
 * Give up the frame `host` holds, as when it closes or unmounts; a claim another host has made since is left alone.
 * @param host - Id of the releasing host.
 */
export const releaseFrame = (host: string) => {
    if (holder.value === host) {
        holder.value = null
    }
}
