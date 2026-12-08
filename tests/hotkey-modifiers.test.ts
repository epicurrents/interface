/**
 * No hotkey names a reserved key as its modifier. The keyboard composable returns before recording a reserved key as
 * the held modifier, so a hotkey whose `modKey` is one can never match and never fires. A hotkey taking Shift or Ctrl
 * says so with `shift` or `control` and leaves `modKey` false.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { settings as appSettings } from '#app/modules/app'
import { settings as accSettings } from '#app/modules/acc/config'
import { settings as eegSettings } from '#app/modules/eeg/config'
import { settings as emgSettings } from '#app/modules/emg/config'
import { settings as ncsSettings } from '#app/modules/ncs/config'

type Hotkeys = Record<string, { modKey?: string | false } | null | undefined>

const MODULES: [string, Hotkeys][] = [
    ['acc', (accSettings as unknown as { hotkeys: Hotkeys }).hotkeys],
    ['eeg', (eegSettings as unknown as { hotkeys: Hotkeys }).hotkeys],
    ['emg', (emgSettings as unknown as { hotkeys: Hotkeys }).hotkeys],
    ['ncs', (ncsSettings as unknown as { hotkeys: Hotkeys }).hotkeys],
]

describe('hotkey modifiers', () => {
    it.each(MODULES)('%s names no reserved key as a modifier', (_name, hotkeys) => {
        const reserved = appSettings.reservedKeys
        const unreachable = Object.entries(hotkeys)
            .filter(([, hotkey]) => typeof hotkey?.modKey === 'string' && reserved.includes(hotkey.modKey))
            .map(([name]) => name)
        expect(unreachable).toEqual([])
    })
})
