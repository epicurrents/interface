/**
 * The montage templates a new montage can start from: those the EEG module ships for a setup, those the deployment
 * adds, and the user's own.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalMontageGroupedTemplate,
    BiosignalMontageTemplate,
    CommonBiosignalSettings,
} from '@epicurrents/core/types'
import { isGroupedTemplate, resolveMontageTemplate } from '@epicurrents/core/util'
import { EegRecording } from '@epicurrents/eeg-module'
import { getUserMontages } from '#store/userMontages'
import { settings } from '../config'

/** A template a new montage can start from. */
export type TemplateSource = {
    /** Can the template be the base of a montage that selects its groups: it declares its groups and has no base. */
    isBase: boolean
    label: string
    /** Is the template one of the user's own. */
    isUser: boolean
    template: BiosignalMontageGroupedTemplate
}

/**
 * The grouped templates of a setup, the shipped ones first. A default montage whose settings entry gives a template
 * of its own is offered from that template under the entry's name, since that is the montage a recording makes. Of
 * the templates sharing a name the first stands for the name, as in a recording. Flat templates, such as some a
 * deployment adds, are left out, since the editor works on groups.
 * @param setup - Name of the setup.
 */
export const templateSources = (setup: string): TemplateSource[] => {
    const moduleSettings = window.__EPICURRENTS__?.RUNTIME?.SETTINGS.modules.eeg as CommonBiosignalSettings | undefined
    const replaced = (moduleSettings?.defaultMontages?.[setup] || [])
                     .flatMap(([name, _label, template]) => (template ? [{ ...template, name }] : []))
    const shipped = [
        ...replaced,
        ...Object.values(EegRecording.DEFAULT_MONTAGES.get(setup)?.montages || {}),
        ...(EegRecording.EXTRA_MONTAGES.get(setup) || []),
        ...(settings.extraMontages[setup] || []),
    ] as (BiosignalMontageTemplate | BiosignalMontageGroupedTemplate)[]
    const sources = [] as TemplateSource[]
    const seen = new Set<string>()
    for (const template of shipped) {
        if (seen.has(template.name)) {
            continue
        }
        seen.add(template.name)
        if (!isGroupedTemplate(template)) {
            continue
        }
        sources.push({
            isBase: !template.base && Array.isArray(template.groups),
            isUser: false,
            label: template.label || template.name,
            template,
        })
    }
    for (const montage of getUserMontages()) {
        if (montage.setup === setup) {
            sources.push({
                isBase: !montage.template.base && Array.isArray(montage.template.groups),
                isUser: true,
                label: montage.template.label,
                template: montage.template,
            })
        }
    }
    return sources
}

/**
 * A template of a setup with its base resolved, so that a copy of it declares its groups itself.
 * @param setup - Name of the setup.
 * @param template - The template.
 * @returns The resolved template, or null if its base is not among the setup's templates.
 */
export const resolvedTemplate = (setup: string, template: BiosignalMontageGroupedTemplate) => {
    const sources = templateSources(setup)
    return resolveMontageTemplate(template, name => sources.find(s => s.template.name === name)?.template)
}
