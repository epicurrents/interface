/**
 * The templates the montage editor offers to start a new montage from: a default montage whose settings entry gives a
 * template of its own is offered from that template, not from the module's template of the same name.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('#store/userMontages', () => ({ getUserMontages: () => [] }))
vi.mock('@epicurrents/eeg-module', () => ({
    EegRecording: {
        DEFAULT_MONTAGES: new Map([['default:10-20', { montages: {
            avg: { name: 'avg', label: 'Shipped average', groups: [] },
            trv: { name: 'trv', label: 'Transverse', groups: [] },
        } }]]),
        EXTRA_MONTAGES: new Map(),
    },
}))
vi.mock('../src/app/modules/eeg/config', () => ({ settings: { extraMontages: {} } }))

import { templateSources } from '../src/app/modules/eeg/montageEditor/sources'

/** Put the module settings `eeg` on the runtime the sources read. */
const withModuleSettings = (eeg: unknown) => {
    ;(window as unknown as { __EPICURRENTS__: unknown }).__EPICURRENTS__ = {
        RUNTIME: { SETTINGS: { modules: { eeg } } },
    }
}

describe('montage editor template sources', () => {
    afterEach(() => {
        delete (window as unknown as { __EPICURRENTS__?: unknown }).__EPICURRENTS__
    })

    it('offers the template a default montage entry gives in place of the shipped one', () => {
        const house = { name: 'house-avg', label: 'House average', groups: [] }
        withModuleSettings({
            defaultMontages: { 'default:10-20': [['rec', 'As recorded'], ['avg', 'Average reference', house]] },
        })
        const sources = templateSources('default:10-20')
        expect(sources.map(s => s.label)).toEqual(['House average', 'Transverse'])
        expect(sources[0].template).toEqual({ ...house, name: 'avg' })
    })

    it('offers no template for a default montage replaced by a flat one', () => {
        const flat = { name: 'avg', label: 'Flat average', channels: [] }
        withModuleSettings({ defaultMontages: { 'default:10-20': [['avg', 'Average reference', flat]] } })
        expect(templateSources('default:10-20').map(s => s.label)).toEqual(['Transverse'])
    })

    it('offers the shipped templates when no entry gives one', () => {
        withModuleSettings({ defaultMontages: { 'default:10-20': [['avg', 'Average reference']] } })
        expect(templateSources('default:10-20').map(s => s.label)).toEqual(['Shipped average', 'Transverse'])
    })
})
