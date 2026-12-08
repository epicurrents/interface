/**
 * A press on a region with nothing focusable under it, such as a plot, moves the focus to the region, so the hotkeys
 * work after a control that kept the focus; a press on a field or with the focus already inside the region does not.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, describe, expect, it } from 'vitest'
import { claimFocusOnPress } from '../src/util/press-focus'

/** A region holding a plot and a field, with a select outside it. */
const layout = () => {
    document.body.innerHTML = `
        <select id="dataset"><option>A</option></select>
        <div id="region" tabindex="-1">
            <canvas id="plot"></canvas>
            <input id="label">
        </div>
    `
    const byId = (id: string) => document.getElementById(id)!
    return { label: byId('label'), plot: byId('plot'), region: byId('region'), select: byId('dataset') }
}

/** Press `target` with the listener in the region's capture phase, as the viewer listens. */
const press = (target: HTMLElement, region: HTMLElement) => {
    let claimed = null as boolean | null
    const listener = (event: Event) => {
        claimed = claimFocusOnPress(event, region)
    }
    region.addEventListener('pointerdown', listener, true)
    target.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    region.removeEventListener('pointerdown', listener, true)
    return claimed
}

afterEach(() => {
    document.body.innerHTML = ''
})

describe('focus on a press', () => {
    it('takes the focus from a control outside the region', () => {
        const { plot, region, select } = layout()
        select.focus()
        expect(press(plot, region)).toBe(true)
        expect(document.activeElement).toBe(region)
    })

    it('takes the focus when nothing has it', () => {
        const { plot, region } = layout()
        expect(press(plot, region)).toBe(true)
        expect(document.activeElement).toBe(region)
    })

    it('leaves a press on a field inside the region to the field', () => {
        const { label, region, select } = layout()
        select.focus()
        expect(press(label, region)).toBe(false)
        expect(document.activeElement).toBe(select)
    })

    it('leaves the focus inside the region where it is', () => {
        const { label, plot, region } = layout()
        label.focus()
        expect(press(plot, region)).toBe(false)
        expect(document.activeElement).toBe(label)
    })
})
