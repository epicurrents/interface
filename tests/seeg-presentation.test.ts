import { describe, expect, it } from 'vitest'
import { settings } from '#app/modules/eeg/config'
import {
    presentedFilterValues,
    presentedMontage,
    presentedSensitivity,
    setupPresentation,
} from '#app/modules/eeg/presentations'
import { presentation, registerSeegPresentation, SEEG_SETUP } from '#app/modules/seeg'

describe('the stereo-EEG presentation', () => {
    const sensitivity = presentation.sensitivity!.uVperCm
    const lowpass = presentation.filters!.lowpass!

    it('is keyed by the setup a recording is built with', () => {
        expect(SEEG_SETUP).toBe('default:seeg')
    })

    it('opens on the bipolar montage', () => {
        expect(presentation.montage).toBe('bipolar')
    })

    it('opens at 500 µV/cm, which it offers among ascending values', () => {
        expect(sensitivity.default).toBe(500)
        expect(sensitivity.availableValues).toContain(500)
        expect([...sensitivity.availableValues].sort((a, b) => a - b)).toEqual(sensitivity.availableValues)
    })

    it('offers every EEG low-pass value and fast ones up to 300 Hz, in ascending order', () => {
        for (const value of settings.filters.lowpass.availableValues) {
            expect(lowpass).toContain(value)
        }
        expect(Math.max(...lowpass)).toBe(300)
        expect([...lowpass].sort((a, b) => a - b)).toEqual(lowpass)
    })

    it('leaves the high-pass and notch values to the settings, and the timebase too', () => {
        expect(presentation.filters!.highpass).toBeUndefined()
        expect(presentation.filters!.notch).toBeUndefined()
        expect(presentation.timebase).toBeUndefined()
        expect(presentation.timebases).toBeUndefined()
    })
})

describe('the values a setup is presented with', () => {
    it('are the settings\' for a setup without a presentation', () => {
        expect(presentedSensitivity(settings, 'default:eeg')).toBe(settings.sensitivity[settings.sensitivityUnit])
        expect(presentedFilterValues(settings, 'default:eeg', 'lowpass')).toBe(settings.filters.lowpass.availableValues)
        expect(presentedMontage(settings, 'default:eeg')).toBe(settings.defaultMontage)
        expect(presentedMontage(settings, undefined)).toBe(settings.defaultMontage)
    })

    it('are the presentation\'s where it gives them, and the settings\' where it does not', () => {
        registerSeegPresentation()
        expect(setupPresentation(settings, SEEG_SETUP)).toBe(presentation)
        expect(presentedMontage(settings, SEEG_SETUP)).toBe('bipolar')
        expect(presentedFilterValues(settings, SEEG_SETUP, 'lowpass')).toBe(presentation.filters!.lowpass)
        expect(presentedFilterValues(settings, SEEG_SETUP, 'highpass')).toBe(settings.filters.highpass.availableValues)
        expect(presentedFilterValues(settings, SEEG_SETUP, 'notch')).toBe(settings.filters.notch.availableValues)
    })

    it('keep the settings\' scale into the base unit under a presented sensitivity', () => {
        registerSeegPresentation()
        expect(presentedSensitivity(settings, SEEG_SETUP)).toEqual({
            availableValues: presentation.sensitivity!.uVperCm.availableValues,
            default: 500,
            scale: settings.sensitivity.uVperCm.scale,
        })
    })

    it('are the settings\' in a unit the presentation does not give', () => {
        registerSeegPresentation()
        const otherUnit = {
            ...settings,
            sensitivity: { ...settings.sensitivity, uVperMm: { availableValues: [5, 10], default: 10, scale: 1e-5 } },
            sensitivityUnit: 'uVperMm',
        }
        expect(presentedSensitivity(otherUnit, SEEG_SETUP)).toBe(otherUnit.sensitivity.uVperMm)
    })
})
