/**
 * Interface event types.
 * @package    epicurrents/interface
 * @copyright  2025 Sampsa Lohi
 * @license    Apache-2.0
 */

/**
 * Names of events emitted under the interface event scope (`EventScopes.INTERFACE`).
 */
export enum InterfaceEvents {
    /**
     * The pointer moved onto an annotation event's label; detail carries `{ resourceId, eventId, electrodes }`, where
     * `electrodes` names the record channels the event involves (`eventElectrodeNames`) and is empty for an event on
     * no channel. Dispatched once per event entered, not on every pointer move.
     */
    ANNOTATION_HOVERED = 'annotation-hovered',
    /** The pointer left the hovered annotation event; detail carries `{ resourceId }`. */
    ANNOTATION_UNHOVERED = 'annotation-unhovered',
    /**
     * The events under a recording's main cursor that its view announces changed; detail carries
     * `{ resourceId, time, eventIds, electrodes }`, where `electrodes` names the record channels those events involve
     * (`eventElectrodeNames`) and both lists are empty when the cursor has left the last of them. Which events count is
     * the view's choice, so a module announces only those its settings name. Dispatched when the set of events changes,
     * not on every cursor move.
     */
    CURSOR_EVENTS_CHANGED = 'cursor-events-changed',
    /**
     * The focused epoch of a centered (semi-epoch) biosignal view changed; detail carries
     * `{ resourceId, epochNumber, epochStart, epochLength }`, with a null `epochNumber` when the
     * view is not in centered epoch display. The epoch index cannot be derived downstream from the
     * view start (adjacent epochs clamp to the same start at the recording edges), so it is pushed.
     */
    EPOCH_CHANGED = 'epoch-changed',
    /** A request for the current focused epoch; the biosignal view answers with `EPOCH_CHANGED`. */
    REQUEST_EPOCH = 'request-epoch',
    /** Command to step the focused epoch; detail carries `{ direction: 'forward' | 'backward' }`. */
    STEP_EPOCH = 'step-epoch',
    /** An interface settings field changed value; detail carries the dotted field path. */
    SETTING_CHANGED = 'setting-changed',
}
