/**
 * The accelerometry filter controls are named as the EEG ones are, by the end of the band each cuts: Low sets the
 * high-pass filter and High the low-pass filter, in that order.
 * @package    epicurrents/interface
 * @copyright  2027 Sampsa Lohi
 * @license    Apache-2.0
 */

import { expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, type App } from 'vue'
import { settings } from '#app/modules/acc/config'
import { init } from '#i18n'
import type { ControlElement } from '#types/interface'

const shown = vi.hoisted(() => ({ controls: [] as unknown[] }))

vi.mock('vuex', async original => ({ ...await original<object>(), useStore: () => ({}) }))
vi.mock('../src/app/modules/acc', () => ({
    useAccContext: () => ({
        ID: 'test',
        RESOURCE: {
            filters: { highpass: 0.5, lowpass: 30 },
            modality: 'acc',
            montages: [],
            onPropertyChange: () => undefined,
            removeAllEventListeners: () => undefined,
            sensitivity: 10,
            videos: [],
        },
        SETTINGS: settings,
        addPropertyChangeHandler: () => undefined,
        removePropertyChangeHandlers: () => undefined,
    }),
}))
vi.mock('#app/controls/ControlsBar.vue', () => ({
    default: defineComponent({
        props: ['controlsLeft'],
        setup: props => () => {
            shown.controls = [...props.controlsLeft]
            return h('div')
        },
    }),
}))

it('names the high-pass filter Low and the low-pass filter High', async () => {
    init({ use: () => undefined } as unknown as App, 'en')
    const { default: AccControls } = await import('#app/modules/acc/components/AccControls.vue')
    const app = createApp(AccControls)
    Object.assign(app.config.globalProperties, {
        $interface: { store: { modules: new Map([['acc', {}]]) } },
        $store: { state: { addEventListener: () => undefined, removeAllEventListeners: () => undefined } },
    })
    app.mount(document.createElement('div'))
    await new Promise(done => setTimeout(done))
    const filters = (shown.controls as ControlElement[]).filter(c => c.id.endsWith('-filter'))
    expect(filters.map(c => [c.label, c.value, c.options?.[1].onclick[0]])).toEqual([
        ['Low', 'highpass-0.5', 'acc.set-highpass-filter'],
        ['High', 'lowpass-30', 'acc.set-lowpass-filter'],
    ])
    app.unmount()
})
