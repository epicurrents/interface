/**
 * The montage editor's model: building a grouped template derivation by derivation, changing its kind without losing
 * anything, and the notices it raises about the common average.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import {
    addDerivation,
    addGroup,
    alignPairs,
    applyReferenceToAll,
    averageElectrodesOf,
    averageNotices,
    changeKind,
    createDerivation,
    createTemplate,
    finishTemplate,
    groupKey,
    groupsInLayoutOrder,
    mirrorDerivation,
    moveDerivation,
    moveGroup,
    pairOf,
    referenceDescriptor,
    referenceFlavour,
    removeDerivation,
    removeGroup,
    renameGroup,
    setAverageElectrodes,
    templateKind,
    type MontageDerivation,
} from '../src/app/modules/eeg/montageEditor/model'

const labelOf = (electrode: string) => electrode.charAt(0).toUpperCase() + electrode.slice(1)
const homologueOf = (electrode: string) => {
    const match = electrode.match(/^(.*?[a-z])(\d+)$/i)
    if (!match) {
        return null
    }
    const n = parseInt(match[2])
    return `${match[1]}${n % 2 ? n + 1 : n - 1}`
}
const names = (template: ReturnType<typeof createTemplate>, key: string) => {
    return template.groups!.find(g => groupKey(g) === key)!.channels.map(c => c.name)
}

describe('the montage editor model', () => {
    it('names derivations by the kind of their reference', () => {
        expect(createDerivation('fp1', ['f7'], labelOf)).toMatchObject({ label: 'Fp1-F7', name: 'fp1-f7' })
        expect(createDerivation('fp1', { type: 'average' }, labelOf))
            .toMatchObject({ label: 'Fp1-AVG', name: 'fp1-avg' })
        expect(createDerivation('c3', { electrodes: ['f3', 'p3'], type: 'local' }, labelOf))
            .toMatchObject({ label: 'C3-LPL', name: 'c3-lpl' })
        expect(createDerivation('fp1', [], labelOf)).toMatchObject({ label: 'Fp1-REF', name: 'fp1' })
        expect(referenceFlavour(['f3', 'p3'])).toBe('local')
    })

    it('builds chains, and their pair on the other side', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), {
            label: 'Temporal', laterality: 's', paired: true,
        })
        expect(template.groups!.map(groupKey)).toEqual(['s:temporal', 'd:temporal'])
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf, { laterality: 's' }))
        template = addDerivation(template, key, createDerivation('f7', ['t7'], labelOf, { laterality: 's' }))
        expect(names(template, key)).toEqual(['fp1-f7', 'f7-t7'])
        template = moveDerivation(template, key, 1, -1)
        expect(names(template, key)).toEqual(['f7-t7', 'fp1-f7'])
        template = removeDerivation(template, key, 0)
        expect(names(template, key)).toEqual(['fp1-f7'])
        const second = addGroup(template, { label: 'Temporal', laterality: 'z' })
        expect(second.key).toBe('z:temporal-2')
        template = moveGroup(second.template, second.key, -2)
        expect(template.groups!.map(groupKey)).toEqual(['z:temporal-2', 's:temporal', 'd:temporal'])
        template = renameGroup(template, key, 'Lateral')
        expect(template.groups!.filter(g => g.name === 'temporal').map(g => g.label)).toEqual(['Lateral', 'Lateral'])
        template = removeGroup(template, second.key)
        expect(template.groups).toHaveLength(2)
    })

    it('keeps the second chain of a pair the mirror image of the first, whichever is listed first', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), {
            label: 'Temporal', laterality: 's', paired: true,
        })
        expect(pairOf(template, key)).toEqual({ first: true, key: 'd:temporal' })
        expect(pairOf(template, 'd:temporal')).toEqual({ first: false, key })
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf, { laterality: 's' }))
        template = addDerivation(template, key, createDerivation('cz', ['pz'], labelOf))
        template = addDerivation(template, key, createDerivation('f7', ['t7'], labelOf, { laterality: 's' }))
        template = alignPairs(template, homologueOf, labelOf)
        // A midline derivation has no counterpart.
        expect(names(template, 'd:temporal')).toEqual(['fp2-f8', 'f8-t8'])
        template = alignPairs(moveDerivation(template, key, 2, -2), homologueOf, labelOf)
        expect(names(template, 'd:temporal')).toEqual(['f8-t8', 'fp2-f8'])
        template = alignPairs(renameGroup(template, key, 'Lateral'), homologueOf, labelOf)
        expect(template.groups![1].label).toBe('Lateral')
        // Listed first, the other side becomes the one followed.
        template = moveGroup(template, 'd:temporal', -1)
        expect(pairOf(template, 'd:temporal')?.first).toBe(true)
        template = alignPairs(removeDerivation(template, 'd:temporal', 0), homologueOf, labelOf)
        expect(names(template, key)).toEqual(['fp1-f7'])
        expect(pairOf(addGroup(template, { label: 'Mid', laterality: 'z' }).template, 'z:mid')).toBeNull()
    })

    it('lays groups out in the order they are listed, and lists them in the order a layout shows them', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), {
            label: 'Temporal', laterality: 's', paired: true,
        })
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf, { laterality: 's' }))
        const midline = addGroup(template, { label: 'Mid', laterality: 'z' })
        template = addDerivation(midline.template, midline.key, createDerivation('fz', ['cz'], labelOf))
        template = alignPairs(template, homologueOf, labelOf)
        expect(finishTemplate(template).layout).toEqual(['temporal', 'mid'])
        // The midline chain between the two sides of the pair.
        template = moveGroup(template, midline.key, -1)
        const finished = finishTemplate(template)
        expect(finished.layout).toEqual([
            { name: 'temporal', primary: true }, 'mid', { name: 'temporal', secondary: true },
        ])
        expect(finishTemplate(changeKind(template, 'alternating')).layout).toEqual(['temporal', 'mid'])
        const shuffled = { ...finished, groups: [...finished.groups!].reverse() }
        expect(groupsInLayoutOrder(shuffled).groups!.map(groupKey)).toEqual(['d:temporal', 'z:mid', 's:temporal'])
        expect(groupsInLayoutOrder({ ...finished, layout: ['mid', 'temporal'] }).groups!.map(groupKey))
            .toEqual(['z:mid', 's:temporal', 'd:temporal'])
    })

    it('puts a crossing chain on the midline', () => {
        const { key, template } = addGroup(createTemplate('transverse', 'Mine'), {
            crossing: true, label: 'Frontal', laterality: 's', paired: true,
        })
        expect(key).toBe('z:frontal')
        expect(template.groups).toHaveLength(1)
        expect(template.groups![0].crossing).toBe(true)
    })

    it('mirrors a derivation to the other side, keeping midline electrodes and weights', () => {
        const bipolar = createDerivation('fp1', ['f7'], labelOf, { laterality: 's' })
        expect(mirrorDerivation(bipolar, homologueOf, labelOf)).toMatchObject({
            active: 'fp2', label: 'Fp2-F8', laterality: 'd', reference: ['f8'],
        })
        const local = createDerivation('c3', { electrodes: [['f3', 1.2], 'cz'], type: 'local' }, labelOf)
        expect(mirrorDerivation(local, homologueOf, labelOf)?.reference).toEqual({
            electrodes: [['f4', 1.2], 'cz'], type: 'local',
        })
        expect(mirrorDerivation(createDerivation('cz', ['pz'], labelOf), homologueOf, labelOf)).toBeNull()
    })

    it('changes the kind without losing a group or a derivation', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), {
            label: 'Temporal', laterality: 's', paired: true,
        })
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf))
        const crossing = addGroup(template, { crossing: true, label: 'Row', laterality: 'z' })
        template = crossing.template
        for (const kind of ['alternating', 'transverse', 'grouped'] as const) {
            const changed = changeKind(template, kind)
            expect(changed.groups).toEqual(template.groups)
            expect(changed.homologous).toBe(kind === 'alternating' ? 'alternate' : 'blocks')
        }
        expect(templateKind(changeKind(template, 'alternating'))).toBe('alternating')
        expect(templateKind(template)).toBe('grouped')
        expect(templateKind(removeGroup(removeGroup(template, 's:temporal'), 'd:temporal'))).toBe('transverse')
    })

    it('references every EEG derivation alike, leaving other modalities alone', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), { label: 'Chain', laterality: '' })
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf))
        template = addDerivation(template, key, createDerivation('roc', ['loc'], labelOf, { modality: 'eog' }))
        template = applyReferenceToAll(template, () => ({ type: 'average' }), labelOf)
        expect(names(template, key)).toEqual(['fp1-avg', 'roc-loc'])
        expect(referenceDescriptor(template).label).toBe('AVE')
    })

    it('writes the average out from its default when an electrode is left out or put back', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), { label: 'All', laterality: '' })
        for (const electrode of ['fp1', 'fp2', 'cz']) {
            template = addDerivation(template, key, createDerivation(electrode, { type: 'average' }, labelOf))
        }
        expect(averageElectrodesOf(template)).toEqual(['fp1', 'fp2', 'cz'])
        template = setAverageElectrodes(template, ['fp1'], false)
        expect(template.averageReference?.electrodes).toEqual(['fp2', 'cz'])
        template = setAverageElectrodes(template, ['fp1'], true)
        expect(template.averageReference?.electrodes).toEqual(['fp2', 'cz', 'fp1'])
    })

    it('points out an electrode left out of the average without its homologue, never a midline one', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), { label: 'All', laterality: '' })
        for (const electrode of ['fp1', 'fp2', 'cz', 'pz']) {
            template = addDerivation(template, key, createDerivation(electrode, { type: 'average' }, labelOf))
        }
        expect(averageNotices(setAverageElectrodes(template, ['cz'], false), homologueOf)).toEqual([])
        const uneven = setAverageElectrodes(template, ['fp1'], false)
        expect(averageNotices(uneven, homologueOf)).toEqual([{ electrode: 'fp1', homologue: 'fp2' }])
        expect(averageNotices(setAverageElectrodes(uneven, ['fp2'], false), homologueOf)).toEqual([])
    })

    it('saves a template without empty groups and with a descriptor of its references', () => {
        let { key, template } = addGroup(createTemplate('grouped', 'Mine'), { label: 'Chain', laterality: '' })
        template = addDerivation(template, key, createDerivation('fp1', ['f7'], labelOf))
        template = addGroup(template, { label: 'Empty', laterality: '' }).template
        const finished = finishTemplate(template)
        expect(finished.groups!.map(g => g.name)).toEqual(['chain'])
        expect(finished.reference).toMatchObject({ common: false, type: 'measured electrode' })
        template = addDerivation(template, key, createDerivation('cz', [], labelOf) as MontageDerivation)
        expect(referenceDescriptor(template).type).toBe('mixed')
    })
})
