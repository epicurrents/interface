import { describe, expect, it } from 'vitest'
import { settings } from '#app/modules/eeg/config'
import { setupPresentation } from '#app/modules/eeg/presentations'
import { presentation, PSG_SETUP, registerPsgPresentation } from '#app/modules/psg'

describe('the polysomnography presentation', () => {
    const offered = presentation.timebases!.secPerPage

    it('is keyed by the setup a study is built with', () => {
        expect(PSG_SETUP).toBe('default:psg')
    })

    it('opens on a page of one scoring epoch, which it offers', () => {
        expect(presentation.timebase).toEqual({ unit: 'secPerPage', value: 30 })
        expect(offered).toContain(30)
    })

    it('offers page lengths in seconds only, in ascending order', () => {
        expect(Object.keys(presentation.timebases!)).toEqual(['secPerPage'])
        expect([...offered].sort((a, b) => a - b)).toEqual(offered)
    })

    it('coarsens its grid as the page lengthens, from page lengths it offers', () => {
        const steps = presentation.gridSteps!
        expect(steps).toEqual([[30, 5], [90, 10], [180, 20], [300, 30]])
        for (let i = 0; i < steps.length; i++) {
            expect(offered).toContain(steps[i][0])
            if (i) {
                expect(steps[i][0]).toBeGreaterThan(steps[i - 1][0])
                expect(steps[i][1]).toBeGreaterThan(steps[i - 1][1])
            }
        }
    })
})

describe('setup presentations in the EEG module', () => {
    it('carry none until a module registers one', () => {
        expect(setupPresentation(settings, PSG_SETUP)).toBeNull()
    })

    it('present a registered setup by its presentation', () => {
        registerPsgPresentation()
        expect(setupPresentation(settings, PSG_SETUP)).toBe(presentation)
    })

    it('present a setup with no entry, or none, by the settings alone', () => {
        expect(setupPresentation(settings, 'default:eeg')).toBeNull()
        expect(setupPresentation(settings, undefined)).toBeNull()
        expect(setupPresentation(settings, 'toString')).toBeNull()
        expect(setupPresentation(settings, '__proto__')).toBeNull()
    })

    it('are found through settings that can be read by property but have no own keys', () => {
        registerPsgPresentation()
        // Like the `useContext` proxy over the interface and core settings.
        const viaProxy = new Proxy({} as typeof settings, {
            get: (_, name) => Reflect.get(settings, name),
            has: (_, name) => Reflect.has(settings, name),
        })
        expect(setupPresentation(viaProxy, PSG_SETUP)).toBe(presentation)
    })
})
