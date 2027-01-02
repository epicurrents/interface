/**
 * The instructions dialog's content: the icons and hotkeys it names exist, its keys follow the hotkey settings, and
 * its texts survive being looked up as translation keys.
 * @package    epicurrents/interface
 * @copyright  2027 Sampsa Lohi
 * @license    Apache-2.0
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp, h, type App } from 'vue'
import { describe, expect, it } from 'vitest'

import InstructionsContent from '#app/InstructionsContent.vue'
import { instructions as general } from '#app/instructions'
import { schemas as accSchemas, settings as accSettings } from '#app/modules/acc/config'
import { schemas as eegSchemas, settings as eegSettings } from '#app/modules/eeg/config'
import { init, T } from '#i18n'
import type { InstructionsSection } from '#types/config'

type Hotkeys = Record<string, { key: string, shift?: boolean }>

const TABS: [string, InstructionsSection[], Hotkeys][] = [
    ['general', general, {}],
    ['acc', accSchemas.instructions.content, accSettings.hotkeys as Hotkeys],
    ['eeg', eegSchemas.instructions.content, eegSettings.hotkeys as Hotkeys],
]
const ICONS = readFileSync(resolve(process.cwd(), 'src/app/icons.ts'), 'utf-8')

/** Render sections and return the element they are in. */
const render = (sections: InstructionsSection[], hotkeys: Hotkeys) => {
    const element = document.createElement('div')
    const app = createApp({ render: () => h(InstructionsContent, { hotkeys, sections }) })
    app.component('app-icon', { props: ['name'], render: () => h('i') })
    app.config.globalProperties.$store = { dispatch: () => undefined } as unknown as typeof app.config.globalProperties.$store
    app.mount(element)
    return element
}

init({ use: () => undefined } as unknown as App, 'en')

describe.each(TABS)('the %s instructions', (_name, sections, hotkeys) => {
    const items = sections.flatMap(section => section.items || [])

    it('have content in every section', () => {
        expect(sections.length).toBeGreaterThan(0)
        expect(sections.filter(s => !s.items?.length && !s.paragraphs?.length)).toEqual([])
    })

    it('name only icons the library offers', () => {
        const missing = items.filter(i => i.icon && !ICONS.includes(`'${i.icon}':`)).map(i => i.icon)
        expect(missing).toEqual([])
    })

    it('name only hotkeys the module has', () => {
        expect(items.filter(i => i.hotkey && !hotkeys[i.hotkey]).map(i => i.hotkey)).toEqual([])
    })

    it('are shown as written when there is no translation', () => {
        const texts = [
            ...sections.flatMap(s => [s.title, ...(s.paragraphs || [])]),
            ...items.flatMap(i => [i.term || '', i.text]),
        ].filter(Boolean)
        expect(texts.filter(text => T(text, 'AppInstructions') !== text)).toEqual([])
    })

    it('list every item', () => {
        expect(render(sections, hotkeys).querySelectorAll('.item')).toHaveLength(items.length)
    })
})

describe('the keys shown', () => {
    const sections = [{ items: [{ hotkey: 'repeat', text: 'Repeat.' }], title: 'Keys' }]
    const keys = (element: Element) => [...element.querySelectorAll('kbd')].map(key => key.textContent)

    it('follow the hotkey setting', () => {
        expect(keys(render(sections, { repeat: { key: 'x', shift: true } }))).toEqual(['Shift', 'X'])
    })

    it('leave out an item whose only name is a hotkey the settings do not have', () => {
        expect(render(sections, {}).querySelectorAll('.item')).toHaveLength(0)
    })
})
