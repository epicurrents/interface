/**
 * Focus for regions the pointer presses without anything focusable under it, such as a signal plot.
 *
 * The hotkeys listen on `window`, and a control that keeps the focus after use, such as a select, can stop the key
 * events before they get there. A plot is no focusable element, and it prevents the default action of a press, so
 * pressing it would leave the focus where it was. `claimFocusOnPress` moves the focus to the pressed region instead,
 * which the region takes with `tabindex="-1"`: focusable from code and by pointer, not a stop in the tab order.
 *
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/**
 * Whether `node` takes the focus itself when pressed: a field, a button, a link, an editable element or one given a
 * tab index.
 * @param node - A node on the press's path.
 */
const takesFocus = (node: EventTarget) => {
    if (!(node instanceof HTMLElement)) {
        return false
    }
    return node.tabIndex >= 0 || node.hasAttribute('tabindex') || node.isContentEditable
}

/**
 * Focus `region` for a press inside it, unless the focus already is inside it or the press lands on something inside
 * it that takes the focus itself. The first leaves an editor open in the region alone, which closes when it loses the
 * focus; the second leaves a field or button its own press. Returns whether the region took the focus.
 * @param event - The press, read on its way down (a capture-phase `pointerdown` listener on the region).
 * @param region - The focusable region, carrying `tabindex="-1"`.
 */
export const claimFocusOnPress = (event: Event, region: HTMLElement): boolean => {
    const active = (region.getRootNode() as Document | ShadowRoot).activeElement
    if (active && region.contains(active)) {
        return false
    }
    for (const node of event.composedPath()) {
        if (node === region) {
            break
        }
        if (takesFocus(node)) {
            return false
        }
    }
    region.focus({ preventScroll: true })
    return true
}
