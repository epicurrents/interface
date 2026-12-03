/**
 * The colour an EEG channel's trace is drawn in, decided in one place so that every reader of it agrees.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { SettingsColor } from '@epicurrents/core/types'

/** The trace colour settings the choice reads. */
type TraceColorSettings = {
    color: Record<string, SettingsColor | undefined> & { default: SettingsColor }
    colorSides?: boolean
}

/**
 * The colour of a channel's trace: its modality's colour, or with sides coloured, an EEG channel's side colour. Raw
 * signals and a modality with no colour of its own (`sao2`, `misc` and any a montage introduces) take the default.
 * @param channel - The channel, by its modality and laterality.
 * @param trace - The module's trace settings.
 * @param raw - Whether the raw signals are shown rather than a montage.
 */
export function traceColor (
    channel: { laterality?: string, modality?: string },
    trace: TraceColorSettings,
    raw = false,
): SettingsColor {
    const type = channel.modality
    if (raw || !type) {
        return trace.color.default
    }
    if (trace.colorSides && type === 'eeg') {
        const sides: Record<string, SettingsColor | undefined> = {
            d: trace.color.dex,
            s: trace.color.sin,
            z: trace.color.mid,
        }
        if (channel.laterality && channel.laterality in sides) {
            return sides[channel.laterality] ?? trace.color.default
        }
    }
    return trace.color[type] ?? trace.color.default
}

/**
 * Whether a colour has a hue. A grey, black or white trace names nothing about its channel, and text in it would
 * only fight the theme's own text colour.
 * @param color - The colour as red, green, blue and alpha.
 */
export function isChromatic (color: SettingsColor) {
    return !(color[0] === color[1] && color[1] === color[2])
}
