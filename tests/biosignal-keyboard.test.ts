/**
 * Which hotkey a key press starts: a hotkey taking Shift is matched by its physical key, since Shift changes the
 * character a key gives. Where every hotkey takes Alt and is matched by its physical key too, the first hotkey listed
 * wins, which is why a viewer lists its Shift hotkeys before the ones sharing their keys.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'
import { useBiosignalKeyboard } from '../src/app/views/biosignal/useBiosignalKeyboard'

const HOTKEYS = {
    montage1: { code: 'Digit1', key: '1' },
    userMontage1: { code: 'Digit1', key: '1', shift: true },
}

/** The hotkey flags a key press sets, the slot hotkeys listed before the core ones as the EEG viewer lists them. */
const pressed = (init: KeyboardEventInit, altOrOpt = false) => {
    let keyboard = null as ReturnType<typeof useBiosignalKeyboard> | null
    const app = createApp(defineComponent({
        setup () {
            const keys = ['userMontage1', 'montage1']
            keyboard = useBiosignalKeyboard(keys, { hotkeys: HOTKEYS }, () => [], () => altOrOpt, vi.fn())
            return () => h('div')
        },
    }))
    app.mount(document.createElement('div'))
    keyboard!.handleKeydown(new KeyboardEvent('keydown', init))
    const flags = Object.entries(keyboard!.hotkeyEvents).filter(([, on]) => on).map(([name]) => name)
    app.unmount()
    return flags
}

describe('hotkey matching', () => {
    it('starts the core montage hotkey on a plain digit', () => {
        expect(pressed({ code: 'Digit1', key: '1' })).toEqual(['montage1'])
    })

    it('starts the slot hotkey on a shifted digit, whatever character the layout gives it', () => {
        expect(pressed({ code: 'Digit1', key: '!', shiftKey: true })).toEqual(['userMontage1'])
        expect(pressed({ code: 'Digit1', key: '+', shiftKey: true })).toEqual(['userMontage1'])
    })

    it('starts nothing without Alt when every hotkey takes Alt', () => {
        expect(pressed({ code: 'Digit1', key: '1' }, true)).toEqual([])
        expect(pressed({ code: 'Digit1', key: '!', shiftKey: true }, true)).toEqual([])
    })

    it('leaves Alt combinations alone when hotkeys do not take Alt', () => {
        expect(pressed({ altKey: true, code: 'Digit1', key: '1' })).toEqual([])
    })

    it('keeps the two apart when every hotkey takes Alt', () => {
        expect(pressed({ altKey: true, code: 'Digit1', key: '¡' }, true)).toEqual(['montage1'])
        expect(pressed({ altKey: true, code: 'Digit1', key: '⁄', shiftKey: true }, true)).toEqual(['userMontage1'])
    })
})
