/**
 * The montage editor's model: operations on the grouped template of the montage being edited.
 *
 * The editor edits a grouped template directly, so what it saves is what a recording is set up with, and each operation
 * returns a new template rather than changing the one it was given, which keeps the template the editor last saved
 * comparable with the one it holds. The kind of a montage — grouped, alternating or transverse — is a matter of how its
 * homologous pairs are shown and how new chains are made, and every template of one kind is also a valid template of
 * the others, so changing the kind never loses a derivation.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type {
    BiosignalChannelTemplate,
    BiosignalLaterality,
    BiosignalMontageGroupedTemplate,
    BiosignalMontageGroupTemplate,
    BiosignalMontageLayoutEntry,
    BiosignalMontageReference,
    BiosignalMontageReferenceSignal,
} from '@epicurrents/core/types'

/** How a montage shows its homologous chains: in blocks, interleaved, or as chains crossing the midline. */
export type MontageKind = 'alternating' | 'grouped' | 'transverse'
/** The kinds of reference a derivation can have. */
export type ReferenceFlavour = 'average' | 'bipolar' | 'common' | 'local'
/** How the electrodes of an individual average reference are weighted. */
export type ReferenceWeighting = 'equal' | 'inverse-distance'
/** A derivation of a montage template, with its electrodes named. */
export type MontageDerivation = BiosignalChannelTemplate & {
    active: string
    reference: BiosignalMontageReference
}
/** An electrode of the setup a montage is made for. */
export type SetupElectrode = {
    label: string
    laterality: BiosignalLaterality
    name: string
}
/** A lateral electrode left out of the common average while its homologue is in it. */
export type AverageNotice = {
    electrode: string
    homologue: string
}

/** Identifies a group of a template: its side and its name, since the two sides of a pair share the name. */
export const groupKey = (group: Pick<BiosignalMontageGroupTemplate, 'laterality' | 'name'>) => {
    return `${group.laterality}:${group.name}`
}

const groupsOf = (template: BiosignalMontageGroupedTemplate) => template.groups || []

/** Is the group on one side, and so one of a pair. */
const isLateral = (group: BiosignalMontageGroupTemplate) => group.laterality === 's' || group.laterality === 'd'

const withGroups = (template: BiosignalMontageGroupedTemplate, groups: BiosignalMontageGroupTemplate[]) => {
    return { ...template, groups } as BiosignalMontageGroupedTemplate
}

const updateGroup = (
    template: BiosignalMontageGroupedTemplate,
    key: string,
    change: (group: BiosignalMontageGroupTemplate) => BiosignalMontageGroupTemplate,
) => {
    return withGroups(template, groupsOf(template).map(g => groupKey(g) === key ? change(g) : g))
}

/** The kind of reference a derivation has. */
export const referenceFlavour = (reference: BiosignalMontageReference | undefined): ReferenceFlavour => {
    if (!reference || (Array.isArray(reference) && !reference.length)) {
        return 'common'
    }
    if (Array.isArray(reference)) {
        return reference.length === 1 ? 'bipolar' : 'local'
    }
    return reference.type
}

/** A name for a group, made from its label and unique among the template's groups. */
const uniqueGroupName = (template: BiosignalMontageGroupedTemplate, label: string) => {
    const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group'
    const taken = new Set(groupsOf(template).map(g => g.name))
    let name = base
    for (let n = 2; taken.has(name); n++) {
        name = `${base}-${n}`
    }
    return name
}

/**
 * Add a chain of derivations to a template. A chain on one side gets its counterpart on the other side when `paired`
 * is set, the two sharing a name as a homologous pair does.
 * @param template - The template.
 * @param props - The chain's label and side, whether it crosses the midline, and whether to add its pair.
 * @returns The template with the chain, and the key of the group added first.
 */
export const addGroup = (
    template: BiosignalMontageGroupedTemplate,
    props: { crossing?: boolean, label: string, laterality: BiosignalLaterality, paired?: boolean },
) => {
    const name = uniqueGroupName(template, props.label)
    const group = {
        channels: [], label: props.label, laterality: props.laterality, name,
    } as BiosignalMontageGroupTemplate
    if (props.crossing) {
        group.crossing = true
        group.laterality = 'z'
    }
    const added = [group]
    if (props.paired && !props.crossing && (props.laterality === 's' || props.laterality === 'd')) {
        added.push({ ...group, laterality: props.laterality === 's' ? 'd' : 's' })
    }
    return { key: groupKey(group), template: withGroups(template, [...groupsOf(template), ...added]) }
}

/**
 * Add a derivation at the end of a group.
 * @param template - The template.
 * @param key - Key of the group.
 * @param derivation - The derivation.
 */
export const addDerivation = (
    template: BiosignalMontageGroupedTemplate,
    key: string,
    derivation: MontageDerivation,
) => {
    return updateGroup(template, key, g => ({ ...g, channels: [...g.channels, derivation] }))
}

/**
 * Make the second chain of every pair the mirror image of the first, the first being the one listed first, so the two
 * sides of a pair always show homologous derivations in the same order and under the same label. A derivation whose
 * active electrode has no homologue, on the midline, has no counterpart on the other side.
 * @param template - The template.
 * @param homologueOf - The homologous electrode of an electrode, or null for one on the midline.
 * @param labelOf - The label of an electrode.
 */
export const alignPairs = (
    template: BiosignalMontageGroupedTemplate,
    homologueOf: (electrode: string) => string | null,
    labelOf: (electrode: string) => string,
) => {
    const firsts = new Map<string, BiosignalMontageGroupTemplate>()
    return withGroups(template, groupsOf(template).map(group => {
        if (!isLateral(group)) {
            return group
        }
        const first = firsts.get(group.name)
        if (!first) {
            firsts.set(group.name, group)
            return group
        }
        const channels = first.channels.flatMap(chan => {
            const mirrored = mirrorDerivation(chan as MontageDerivation, homologueOf, labelOf)
            return mirrored ? [mirrored] : []
        })
        return { ...group, channels, label: first.label }
    }))
}

/**
 * Apply one kind of reference to every derivation of the EEG modality, keeping each derivation's active electrode. A
 * bipolar reference cannot be applied this way, since each derivation has its own reference electrode.
 * @param template - The template.
 * @param reference - Gives the reference of a derivation from its active electrode.
 * @param labelOf - The label of an electrode.
 */
export const applyReferenceToAll = (
    template: BiosignalMontageGroupedTemplate,
    reference: (active: string) => BiosignalMontageReference,
    labelOf: (electrode: string) => string,
) => {
    return withGroups(template, groupsOf(template).map(g => ({
        ...g,
        channels: (g.channels as MontageDerivation[]).map(chan => {
            return chan.modality === 'eeg' ? createDerivation(chan.active, reference(chan.active), labelOf, chan) : chan
        }),
    })))
}

/**
 * Every lateral electrode left out of the template's common average while its homologue is in it. Leaving out one side
 * only makes the average lean towards the other, which every derivation referenced to it then shows as a slight
 * asymmetry; the editor points this out without refusing it, since a one-sided exclusion can be what the reader wants.
 * @param template - The template.
 * @param homologueOf - The homologous electrode of an electrode, or null for one on the midline.
 */
export const averageNotices = (
    template: BiosignalMontageGroupedTemplate,
    homologueOf: (electrode: string) => string | null,
): AverageNotice[] => {
    const average = new Set(averageElectrodesOf(template))
    const candidates = new Set([...averageCandidates(template), ...average])
    const notices = [] as AverageNotice[]
    for (const electrode of candidates) {
        const homologue = homologueOf(electrode)
        if (!average.has(electrode) && homologue && average.has(homologue)) {
            notices.push({ electrode, homologue })
        }
    }
    return notices
}

/** The active electrodes of the derivations referenced to the average, which is the average by default. */
const averageCandidates = (template: BiosignalMontageGroupedTemplate) => {
    const actives = [] as string[]
    for (const group of groupsOf(template)) {
        for (const chan of group.channels as MontageDerivation[]) {
            if (referenceFlavour(chan.reference) === 'average' && typeof chan.active === 'string') {
                actives.push(chan.active)
            }
        }
    }
    return [...new Set(actives)]
}

/** The electrodes the template's common average is computed over. */
export const averageElectrodesOf = (template: BiosignalMontageGroupedTemplate) => {
    return template.averageReference?.electrodes ?? averageCandidates(template)
}

/**
 * Change the kind of a montage. Only how its pairs are shown changes; its groups and derivations are kept.
 * @param template - The template.
 * @param kind - The new kind.
 */
export const changeKind = (template: BiosignalMontageGroupedTemplate, kind: MontageKind) => {
    const homologous = kind === 'alternating' ? 'alternate' : 'blocks'
    return { ...template, homologous } as BiosignalMontageGroupedTemplate
}

/**
 * A derivation of `active` against `reference`, named and labelled by the kind of reference as the shipped montages
 * are: `Fp1-F7` for a bipolar one, `Fp1-AVG` for the common average, `Fp1-LPL` for an individual average and `Fp1-REF`
 * for the recording reference.
 * @param active - Name of the active electrode.
 * @param reference - The reference.
 * @param labelOf - The label of an electrode.
 * @param base - Properties to keep from a derivation this one replaces.
 */
export const createDerivation = (
    active: string,
    reference: BiosignalMontageReference,
    labelOf: (electrode: string) => string,
    base?: Partial<MontageDerivation>,
): MontageDerivation => {
    const flavour = referenceFlavour(reference)
    const [suffix, labelSuffix] = flavour === 'bipolar'
                                ? [(reference as string[])[0], labelOf((reference as string[])[0])]
                                : flavour === 'average' ? ['avg', 'AVG']
                                : flavour === 'local' ? ['lpl', 'LPL']
                                : ['', 'REF']
    return {
        ...base,
        active,
        label: `${labelOf(active)}-${labelSuffix}`,
        laterality: base?.laterality ?? '',
        modality: base?.modality ?? 'eeg',
        name: suffix ? `${active}-${suffix}` : active,
        reference,
        unit: base?.unit ?? 'uV',
    }
}

/**
 * A new, empty template of the given kind for a user montage.
 * @param kind - The kind of montage.
 * @param label - The montage's label.
 */
export const createTemplate = (kind: MontageKind, label: string): BiosignalMontageGroupedTemplate => ({
    description: '',
    electrodes: [],
    groups: [],
    homologous: kind === 'alternating' ? 'alternate' : 'blocks',
    label,
    name: 'user:new',
    reference: null,
})

/**
 * Leave an electrode out of the template's common average or put it back. The first change writes the average out
 * from its default, the active electrodes of the derivations referenced to it.
 * @param template - The template.
 * @param electrodes - The electrodes.
 * @param included - Put them in (true) or leave them out (false).
 */
export const setAverageElectrodes = (
    template: BiosignalMontageGroupedTemplate,
    electrodes: string[],
    included: boolean,
) => {
    const average = averageElectrodesOf(template)
    const next = included
               ? [...average, ...electrodes.filter(e => !average.includes(e))]
               : average.filter(e => !electrodes.includes(e))
    return { ...template, averageReference: { ...template.averageReference, electrodes: next } }
}

/**
 * The derivation of the contralateral side for a derivation, its electrodes replaced by their homologues; null when
 * the active electrode has none, since a derivation on the midline has no counterpart.
 * @param derivation - The derivation.
 * @param homologueOf - The homologous electrode of an electrode, or null for one on the midline.
 * @param labelOf - The label of an electrode.
 */
export const mirrorDerivation = (
    derivation: MontageDerivation,
    homologueOf: (electrode: string) => string | null,
    labelOf: (electrode: string) => string,
): MontageDerivation | null => {
    const active = homologueOf(derivation.active)
    if (!active) {
        return null
    }
    // A reference electrode on the midline is its own counterpart.
    const mirror = (electrode: string | [string, number]): string | [string, number] => {
        return Array.isArray(electrode)
             ? [homologueOf(electrode[0]) ?? electrode[0], electrode[1]]
             : homologueOf(electrode) ?? electrode
    }
    const reference = derivation.reference
    const mirrored = Array.isArray(reference) ? reference.map(mirror)
                   : reference.type === 'local'
                   ? { electrodes: reference.electrodes.map(mirror), type: 'local' as const }
                   : { ...reference }
    const laterality = derivation.laterality === 's' ? 'd' : derivation.laterality === 'd' ? 's' : derivation.laterality
    return createDerivation(active, mirrored, labelOf, { ...derivation, laterality })
}

/**
 * Move an item of a list by `delta` places, within the list's bounds.
 * @param items - The list.
 * @param index - Index of the item.
 * @param delta - How many places to move it; negative moves it towards the start.
 */
const move = <T>(items: T[], index: number, delta: number) => {
    const target = Math.max(0, Math.min(items.length - 1, index + delta))
    if (index < 0 || index >= items.length || target === index) {
        return items
    }
    const moved = [...items]
    const [item] = moved.splice(index, 1)
    moved.splice(target, 0, item)
    return moved
}

/**
 * Move a derivation within its group.
 * @param template - The template.
 * @param key - Key of the group.
 * @param index - Index of the derivation in the group.
 * @param delta - How many places to move it; negative moves it up.
 */
export const moveDerivation = (
    template: BiosignalMontageGroupedTemplate,
    key: string,
    index: number,
    delta: number,
) => {
    return updateGroup(template, key, g => ({ ...g, channels: move(g.channels, index, delta) }))
}

/**
 * Move a group among the template's groups, which is the order they are shown in.
 * @param template - The template.
 * @param key - Key of the group.
 * @param delta - How many places to move it; negative moves it up.
 */
export const moveGroup = (template: BiosignalMontageGroupedTemplate, key: string, delta: number) => {
    const groups = groupsOf(template)
    return withGroups(template, move(groups, groups.findIndex(g => groupKey(g) === key), delta))
}

/**
 * The other chain of a pair, and whether the group is the first of the two, which is the one listed first and the one
 * edited; null for a group that is not one of a pair.
 * @param template - The template.
 * @param key - Key of the group.
 */
export const pairOf = (template: BiosignalMontageGroupedTemplate, key: string) => {
    const groups = groupsOf(template)
    const index = groups.findIndex(g => groupKey(g) === key)
    const group = groups[index]
    if (!group || !isLateral(group)) {
        return null
    }
    const pairIndex = groups.findIndex(g => g.name === group.name && isLateral(g) && g.laterality !== group.laterality)
    return pairIndex < 0 ? null : { first: index < pairIndex, key: groupKey(groups[pairIndex]) }
}

/**
 * The reference descriptor of a template, from the kind of reference its EEG derivations have.
 * @param template - The template.
 */
export const referenceDescriptor = (template: BiosignalMontageGroupedTemplate): BiosignalMontageReferenceSignal => {
    const flavours = new Set<ReferenceFlavour>()
    for (const group of groupsOf(template)) {
        for (const chan of group.channels as MontageDerivation[]) {
            if (chan.modality === 'eeg') {
                flavours.add(referenceFlavour(chan.reference))
            }
        }
    }
    const only = flavours.size === 1 ? [...flavours][0] : null
    const unit = 'uV'
    switch (only) {
        case 'average':
            return { common: true, description: 'computed average', label: 'AVE', type: 'computed common', unit }
        case 'common':
            return { common: true, description: 'recording reference', label: 'REF', type: 'measured common', unit }
        case 'local':
            return { common: false, description: 'local average', label: 'LPL', type: 'computed unique', unit }
        case 'bipolar':
            return { common: false, description: 'bipolar', label: '', type: 'measured electrode', unit }
        default:
            return { common: false, description: 'mixed', label: '', type: 'mixed', unit }
    }
}

/**
 * Remove a derivation from a group.
 * @param template - The template.
 * @param key - Key of the group.
 * @param index - Index of the derivation in the group.
 */
export const removeDerivation = (template: BiosignalMontageGroupedTemplate, key: string, index: number) => {
    return updateGroup(template, key, g => ({ ...g, channels: g.channels.filter((_c, i) => i !== index) }))
}

/**
 * Remove a group from a template.
 * @param template - The template.
 * @param key - Key of the group.
 */
export const removeGroup = (template: BiosignalMontageGroupedTemplate, key: string) => {
    return withGroups(template, groupsOf(template).filter(g => groupKey(g) !== key))
}

/**
 * Replace a derivation of a group.
 * @param template - The template.
 * @param key - Key of the group.
 * @param index - Index of the derivation in the group.
 * @param derivation - The derivation to put in its place.
 */
export const replaceDerivation = (
    template: BiosignalMontageGroupedTemplate,
    key: string,
    index: number,
    derivation: MontageDerivation,
) => {
    return updateGroup(template, key, g => ({ ...g, channels: g.channels.map((c, i) => i === index ? derivation : c) }))
}

/**
 * Change the label of a group, and of its pair, which shares its name.
 * @param template - The template.
 * @param key - Key of the group.
 * @param label - The new label.
 */
export const renameGroup = (template: BiosignalMontageGroupedTemplate, key: string, label: string) => {
    const name = groupsOf(template).find(g => groupKey(g) === key)?.name
    return withGroups(template, groupsOf(template).map(g => g.name === name ? { ...g, label } : g))
}

/**
 * The template as it is saved: its reference descriptor written from its derivations, and groups without derivations
 * left out, since a group must show something.
 * @param template - The template.
 */
export const finishTemplate = (template: BiosignalMontageGroupedTemplate): BiosignalMontageGroupedTemplate => {
    if (template.base) {
        return template
    }
    const finished = withGroups(template, groupsOf(template).filter(g => g.channels.length))
    return { ...finished, layout: layoutOf(finished), reference: referenceDescriptor(finished) }
}

/**
 * A template's groups in the order its layout shows them, which is the order the editor lists and edits them in. A
 * pair placed by name is listed side by side, the side declared first first; a pair placed side by side by its primary
 * and secondary entries is listed at the two places. Groups the layout leaves out follow, as they are shown.
 * @param template - The template.
 */
export const groupsInLayoutOrder = (template: BiosignalMontageGroupedTemplate) => {
    const groups = groupsOf(template)
    if (template.base || !template.layout?.length) {
        return template
    }
    const listed = [] as BiosignalMontageGroupTemplate[]
    const list = (group: BiosignalMontageGroupTemplate | undefined) => {
        if (group && !listed.includes(group)) {
            listed.push(group)
        }
    }
    for (const entry of template.layout) {
        const named = groups.filter(g => g.name === (typeof entry === 'string' ? entry : entry.name))
        if (typeof entry === 'string' || (!entry.primary && !entry.secondary && !entry.laterality)) {
            named.forEach(list)
        } else if (entry.laterality) {
            list(named.find(g => g.laterality === entry.laterality))
        } else {
            list(entry.primary ? named[0] : named[1] ?? named[0])
        }
    }
    groups.forEach(list)
    return withGroups(template, listed)
}

/**
 * The layout that shows a template's groups in the order they are listed. A pair listed side by side is placed by its
 * name, which shows the two sides in the order the reader has chosen; a pair with other groups between its two sides
 * is placed by its primary and secondary sides, the one listed first being the primary. An interleaved pair is shown
 * together wherever its first side is listed.
 * @param template - The template.
 */
const layoutOf = (template: BiosignalMontageGroupedTemplate) => {
    const groups = groupsOf(template)
    const layout = [] as BiosignalMontageLayoutEntry[]
    const placed = new Set<BiosignalMontageGroupTemplate>()
    /** Names of the pairs whose primary side has been placed apart from its secondary one. */
    const split = new Set<string>()
    groups.forEach((group, index) => {
        if (placed.has(group)) {
            return
        }
        placed.add(group)
        if (split.has(group.name)) {
            layout.push({ name: group.name, secondary: true })
            return
        }
        const pair = isLateral(group)
                   ? groups.find(g => g.name === group.name && isLateral(g) && g.laterality !== group.laterality)
                   : undefined
        if (pair && groups[index + 1] !== pair && template.homologous !== 'alternate') {
            split.add(group.name)
            layout.push({ name: group.name, primary: true })
            return
        }
        if (pair) {
            placed.add(pair)
        }
        layout.push(group.name)
    })
    return layout
}

/**
 * The kind of a template, read from how it shows its pairs and whether its chains cross the midline.
 * @param template - The template.
 */
export const templateKind = (template: BiosignalMontageGroupedTemplate): MontageKind => {
    if (template.homologous === 'alternate') {
        return 'alternating'
    }
    const groups = groupsOf(template)
    const crossing = groups.some(g => g.crossing)
    const paired = groups.some(g => g.laterality === 's' || g.laterality === 'd')
    return crossing && !paired ? 'transverse' : 'grouped'
}
