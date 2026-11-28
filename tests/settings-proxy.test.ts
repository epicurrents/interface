/**
 * Unit tests for the settings a component reads through `useContext`: one object joining the interface's settings of a
 * module and the core module's. A field both declare is itself joined, and it has to enumerate as well as read —
 * `_userDefinable` is enumerated to decide which settings the user may change, and a joined object listing no keys
 * leaves every setting of the module disabled.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import INTERFACE, { useContext } from '../src/config'

const store = (modules: Record<string, unknown>) => ({
    state: { APP: { runningId: 0 }, SETTINGS: { app: {}, modules } },
}) as never

describe('settings joined from the interface and the core module', () => {
    beforeEach(() => {
        ;(window as unknown as { __EPICURRENTS__: unknown }).__EPICURRENTS__ = { RUNTIME: null }
    })
    afterEach(() => {
        INTERFACE.modules.delete('test-module')
    })

    it('lists the keys of both sources in a field both declare', () => {
        INTERFACE.modules.set('test-module', {
            settings: { _userDefinable: { defaultMontage: String, groupGap: Number } },
        } as never)
        const { SETTINGS } = useContext(store({ 'test-module': { _userDefinable: { montageSideOrder: String } } }),
                                        'test-module')
        const userDefinable = SETTINGS._userDefinable as Record<string, unknown>
        expect(Object.keys(userDefinable).sort()).toEqual(['defaultMontage', 'groupGap', 'montageSideOrder'])
        expect(userDefinable.montageSideOrder).toBe(String)
        expect(Object.entries(userDefinable)).toHaveLength(3)
    })

    it('lists a key once when both sources have it, with the interface value', () => {
        INTERFACE.modules.set('test-module', { settings: { shared: 'interface', own: 1 } } as never)
        const { SETTINGS } = useContext(store({ 'test-module': { shared: 'core', core: 2 } }), 'test-module')
        expect(Object.keys(SETTINGS).sort()).toEqual(['core', 'own', 'shared'])
        expect({ ...SETTINGS }).toEqual({ core: 2, own: 1, shared: 'interface' })
    })
})
