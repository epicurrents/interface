/**
 * A radiology study rendered by a viewer page the host serves.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { GenericResource } from '@epicurrents/core'

/** The modality every radiology resource carries. */
export const RADIOLOGY_MODALITY = 'rad'
/**
 * Type of the message a framed viewer page posts to its parent window to ask for the way back: `{ type: <this> }`.
 * The radiology view honours it from its own frame and its own origin only.
 */
export const RADIOLOGY_RETURN_MESSAGE = 'epicurrents:radiology:return'
/**
 * Type of the message posted into a framed viewer page to mark the contacts an event of the recording beside it
 * involves: `{ type: <this>, contacts: string[] }`, the electrode names of the event. The page matches them to the
 * segment labels of its segmentations.
 */
export const RADIOLOGY_HIGHLIGHT_MESSAGE = 'epicurrents:radiology:highlight'
/** Type of the message posted into a framed viewer page to take back the last highlight: `{ type: <this> }`. */
export const RADIOLOGY_CLEAR_MESSAGE = 'epicurrents:radiology:clear'
/**
 * Type of the message a framed viewer page posts to its parent window, once it has loaded, when its study places
 * contacts: `{ type: <this>, count: number }`. A host answering it with `RADIOLOGY_SHOW_CONTACTS_MESSAGE` offers the
 * toggle for every contact itself, and the page then shows none of its own.
 */
export const RADIOLOGY_CONTACTS_MESSAGE = 'epicurrents:radiology:contacts'
/**
 * Type of the message posted into a framed viewer page to show every contact its study places, or only the highlighted
 * ones again: `{ type: <this>, shown: boolean }`.
 */
export const RADIOLOGY_SHOW_CONTACTS_MESSAGE = 'epicurrents:radiology:show-contacts'

/**
 * A study the application does not read itself: it holds the address of a page that renders the study, which the
 * radiology view frames. What the page is (a DICOM viewer under the host's own mount, typically) is the host's choice,
 * so the resource is ready as soon as it exists and knows nothing about the study's format.
 *
 * A study attached to a recording it was made alongside is listed as one of that recording's `childResources`, and
 * the way back from the study passes through the recording.
 */
export default class RadiologyResource extends GenericResource {
    protected _viewerUrl: string

    /**
     * Create a radiology resource.
     * @param name - Display name of the resource.
     * @param viewerUrl - Address of the page that renders the study, framed by the radiology view.
     */
    constructor (name: string, viewerUrl: string) {
        super(name, RADIOLOGY_MODALITY)
        this._viewerUrl = viewerUrl
        this._state = 'ready'
    }

    /** Address of the page that renders the study. */
    get viewerUrl () {
        return this._viewerUrl
    }

    destroy () {
        this._viewerUrl = ''
        super.destroy()
    }
}
