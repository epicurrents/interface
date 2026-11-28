<template>
    <div data-component="montage-editor">
        <!-- Starting a new montage. -->
        <section v-if="view === 'start'" class="start">
            <h3>{{ $t('What kind of montage?') }}</h3>
            <div class="kinds">
                <button v-for="kind in KINDS" :key="`kind-${kind.value}`"
                    class="kind"
                    type="button"
                    @click="startNew(kind.value)"
                >
                    <montage-head
                        compact
                        :electrodes="electrodes"
                        :links="kind.links"
                    ></montage-head>
                    <strong>{{ $t(kind.label) }}</strong>
                    <span>{{ $t(kind.description) }}</span>
                </button>
            </div>
            <h3>{{ $t('Or start from a montage') }}</h3>
            <div class="from-existing">
                <wa-select
                    :placeholder="$t('Choose a montage')"
                    size="s"
                    :value="sourceName"
                    @change="selectSource"
                >
                    <wa-option v-for="source in sources" :key="`source-${source.template.name}`"
                        :value="source.template.name"
                    >
                        {{ source.isUser ? source.label : $t(source.label) }}
                    </wa-option>
                </wa-select>
                <wa-button
                    appearance="plain"
                    :disabled="!sourceName || undefined"
                    size="s"
                    @click="startFromCopy"
                >
                    {{ $t('Copy it') }}
                </wa-button>
                <wa-button
                    appearance="plain"
                    :disabled="!selectedSource?.isBase || undefined"
                    size="s"
                    @click="startFromBase"
                >
                    {{ $t('Choose groups of it') }}
                </wa-button>
            </div>
            <div class="start-footer">
                <wa-button appearance="plain" size="s" variant="brand" @click="showList">
                    {{ $t('Your montages') }}
                </wa-button>
            </div>
        </section>
        <!-- The user's montages. -->
        <section v-else-if="view === 'list'" class="list">
            <p v-if="!userMontages.length" class="faint">{{ $t('You have no montages of your own yet.') }}</p>
            <ul v-else>
                <li v-for="montage in userMontages" :key="`montage-${montage.id}`">
                    <span class="label">{{ montage.template.label }}</span>
                    <span v-if="montage.setup !== setupName" class="faint">{{ setupLabel(montage.setup) }}</span>
                    <wa-button
                        appearance="plain"
                        :disabled="montage.setup !== setupName || undefined"
                        size="s"
                        @click="editMontage(montage.id)"
                    >
                        <app-icon name="pencil" slot="start"></app-icon>
                        {{ $t('Edit') }}
                    </wa-button>
                    <wa-button
                        appearance="plain"
                        size="s"
                        @click="togglePinned(montage.id)"
                    >
                        <app-icon :name="pinIcon(montage)" slot="start"></app-icon>
                        {{ pinLabel(montage) }}
                    </wa-button>
                </li>
            </ul>
            <div class="start-footer">
                <wa-button appearance="plain" size="s" variant="brand" @click="showStart">
                    <app-icon name="plus" slot="start"></app-icon>
                    {{ $t('New montage') }}
                </wa-button>
            </div>
        </section>
        <!-- Editing a montage. -->
        <section v-else-if="template" class="edit">
            <wa-input class="name"
                :label="$t('Name')"
                size="s"
                :value="template.label"
                @input="setLabel"
            ></wa-input>
            <wa-select v-if="!template.base" class="kind-select"
                :label="$t('Kind')"
                size="s"
                :value="kind"
                @change="setKind"
            >
                <wa-option v-for="k in KINDS" :key="`kind-option-${k.value}`" :value="k.value">
                    {{ $t(k.label) }}
                </wa-option>
            </wa-select>
            <span v-else class="kind-select faint">{{ $t('Built from {base}', { base: baseLabel }) }}</span>
            <div v-if="template.base" class="base-groups">
                <p class="faint">{{ $t('Choose the groups of the base montage to show, and their order.') }}</p>
                <ul>
                    <li v-for="(entry, idx) in baseEntries" :key="`base-${entry.key}`">
                        <wa-checkbox
                            :checked="entry.selected || undefined"
                            size="s"
                            @change="toggleBaseEntry(entry.key)"
                        >
                            {{ entry.label }}
                        </wa-checkbox>
                        <wa-button
                            appearance="plain"
                            :disabled="!entry.selected || idx === 0 || undefined"
                            size="s"
                            @click="moveBaseEntry(entry.key, -1)"
                        >
                            <app-icon :label="$t('Move up')" name="angle-up"></app-icon>
                        </wa-button>
                        <wa-button
                            appearance="plain"
                            :disabled="!entry.selected || idx === selectedBaseCount - 1 || undefined"
                            size="s"
                            @click="moveBaseEntry(entry.key, 1)"
                        >
                            <app-icon :label="$t('Move down')" name="angle-down"></app-icon>
                        </wa-button>
                    </li>
                </ul>
            </div>
            <template v-else>
                <wa-radio-group class="head-mode"
                    :label="$t('Clicking an electrode')"
                    orientation="horizontal"
                    size="s"
                    :value="headMode"
                    @change="setHeadMode"
                >
                    <wa-radio appearance="button" value="derive">{{ $t('adds a derivation') }}</wa-radio>
                    <wa-radio appearance="button" value="average">{{ $t('changes the average') }}</wa-radio>
                    <wa-radio
                        appearance="button"
                        :disabled="!selectedIsLocal || undefined"
                        value="neighbours"
                    >
                        {{ $t('changes the neighbours') }}
                    </wa-radio>
                </wa-radio-group>
                <div class="group-actions">
                    <wa-button v-if="kind === 'transverse'"
                        appearance="filled"
                        size="s"
                        variant="brand"
                        @click="addChain('crossing')"
                    >
                        <app-icon name="plus" slot="start"></app-icon>
                        {{ $t('Add a row') }}
                    </wa-button>
                    <wa-button v-else
                        appearance="filled"
                        size="s"
                        variant="brand"
                        @click="addChain('pair')"
                    >
                        <app-icon name="plus" slot="start"></app-icon>
                        {{ $t('Add a left and right chain') }}
                    </wa-button>
                    <wa-button
                        appearance="filled"
                        size="s"
                        @click="addChain('midline')"
                    >
                        <app-icon name="plus" slot="start"></app-icon>
                        {{ $t('Add a midline chain') }}
                    </wa-button>
                    <!-- Signals go into the selected polygraphic group; a new group can always be added. -->
                    <wa-dropdown class="polygraphic-menu" hoist @wa-select="selectPolygraphic">
                        <wa-button slot="trigger"
                            appearance="filled"
                            :disabled="!polygraphicSignals.length || undefined"
                            size="s"
                            with-caret
                        >
                            <app-icon name="plus" slot="start"></app-icon>
                            {{ $t('Add polygraphic signals') }}
                        </wa-button>
                        <wa-dropdown-item v-for="signal in polygraphicSignals" :key="`polygraphic-${signal.value}`"
                            :disabled="!canAddSignal(signal.channel) || undefined"
                            :value="signal.value"
                        >
                            {{ signal.label }}
                        </wa-dropdown-item>
                        <wa-divider></wa-divider>
                        <wa-dropdown-item value="new">{{ $t('Add a new polygraphic group') }}</wa-dropdown-item>
                    </wa-dropdown>
                </div>
                <div class="head-pane">
                    <div class="head">
                        <montage-head
                            :electrodes="electrodes"
                            :links="headLinks"
                            :marks="headMarks"
                            v-on:select="clickElectrode"
                        ></montage-head>
                    </div>
                    <p class="hint faint">{{ headHint }}</p>
                    <div class="new-derivation">
                        <wa-select
                            :label="$t('New derivations are referenced to')"
                            size="s"
                            :value="newReference"
                            @change="setNewReference"
                        >
                            <wa-option v-for="flavour in FLAVOURS" :key="`new-ref-${flavour.value}`"
                                :value="flavour.value"
                            >
                                {{ $t(flavour.explained || flavour.label) }}
                            </wa-option>
                        </wa-select>
                    </div>
                </div>
                <div class="groups-pane">
                    <wa-scroller class="groups" orientation="vertical">
                        <p v-if="!template.groups?.length" class="faint">
                            {{ $t('Add a chain, then click electrodes on the head to add its derivations.') }}
                        </p>
                        <div v-for="(group, gIdx) in template.groups" :key="`group-${groupKey(group)}`"
                            :class="groupClasses(group)"
                            @click="selectGroup(groupKey(group))"
                        >
                            <div class="group-header">
                                <span v-if="isSecondOfPair(group)" class="name">{{ group.label || group.name }}</span>
                                <wa-input v-else
                                    size="s"
                                    :value="group.label || group.name"
                                    @input="renameGroupFrom($event, groupKey(group))"
                                ></wa-input>
                                <span class="side faint">{{ $t(positionLabel(group)) }}</span>
                                <wa-button
                                    appearance="plain"
                                    :disabled="gIdx === 0 || undefined"
                                    size="s"
                                    @click.stop="moveGroupBy(groupKey(group), -1)"
                                >
                                    <app-icon :label="$t('Move up')" name="angle-up"></app-icon>
                                </wa-button>
                                <wa-button
                                    appearance="plain"
                                    :disabled="gIdx === (template.groups?.length || 0) - 1 || undefined"
                                    size="s"
                                    @click.stop="moveGroupBy(groupKey(group), 1)"
                                >
                                    <app-icon :label="$t('Move down')" name="angle-down"></app-icon>
                                </wa-button>
                                <wa-button
                                    appearance="plain"
                                    :disabled="isSecondOfPair(group) || undefined"
                                    size="s"
                                    variant="danger"
                                    @click.stop="deleteGroup(groupKey(group))"
                                >
                                    <app-icon :label="$t('Remove the chain')" name="trash"></app-icon>
                                </wa-button>
                            </div>
                            <!-- The second chain of a pair is the mirror image of the first, and is edited there. -->
                            <template v-if="!isSecondOfPair(group)">
                                <p v-if="!group.channels.length" class="empty faint">{{ $t('No derivations yet.') }}</p>
                                <div v-for="(chan, cIdx) in group.channels" :key="`chan-${groupKey(group)}-${cIdx}`"
                                    :class="['derivation', { selected: isSelectedDerivation(groupKey(group), cIdx) }]"
                                    @click.stop="selectDerivation(groupKey(group), cIdx)"
                                >
                                    <span class="label">{{ chan.label }}</span>
                                    <wa-select
                                        size="s"
                                        :value="flavourOf(chan)"
                                        @change="setDerivationReference($event, groupKey(group), cIdx)"
                                    >
                                        <wa-option v-for="flavour in FLAVOURS" :key="`ref-${cIdx}-${flavour.value}`"
                                            :disabled="!canUseFlavour(flavour.value, chan) || undefined"
                                            :value="flavour.value"
                                        >
                                            {{ $t(flavour.label) }}
                                        </wa-option>
                                    </wa-select>
                                    <wa-button
                                        appearance="plain"
                                        :disabled="cIdx === 0 || undefined"
                                        size="s"
                                        @click.stop="moveDerivationBy(groupKey(group), cIdx, -1)"
                                    >
                                        <app-icon :label="$t('Move up')" name="angle-up"></app-icon>
                                    </wa-button>
                                    <wa-button
                                        appearance="plain"
                                        :disabled="cIdx === group.channels.length - 1 || undefined"
                                        size="s"
                                        @click.stop="moveDerivationBy(groupKey(group), cIdx, 1)"
                                    >
                                        <app-icon :label="$t('Move down')" name="angle-down"></app-icon>
                                    </wa-button>
                                    <wa-button
                                        appearance="plain"
                                        size="s"
                                        variant="danger"
                                        @click.stop="deleteDerivation(groupKey(group), cIdx)"
                                    >
                                        <app-icon :label="$t('Remove the derivation')" name="trash"></app-icon>
                                    </wa-button>
                                </div>
                            </template>
                        </div>
                    </wa-scroller>
                </div>
                <div class="reference-pane">
                    <h4>{{ $t('Reference') }}</h4>
                    <p class="faint">{{ $t('Reference every derivation to') }}</p>
                    <div class="apply-all">
                        <wa-button appearance="plain" size="s" @click="referenceAll('common')">
                            {{ $t('recording reference') }}
                        </wa-button>
                        <wa-button appearance="plain" size="s" @click="referenceAll('average')">
                            {{ $t('common average') }}
                        </wa-button>
                        <wa-button appearance="plain" size="s" @click="referenceAll('local')">
                            {{ $t('average of its neighbours') }}
                        </wa-button>
                    </div>
                    <template v-if="usesAverage">
                        <h4>{{ $t('Common average') }}</h4>
                        <wa-button appearance="plain" size="s" @click="leaveOutFrontopolars">
                            {{ $t('Leave out Fp1 and Fp2') }}
                        </wa-button>
                        <wa-switch
                            :checked="excludesActive || undefined"
                            size="s"
                            @change="toggleExcludeActive"
                        >
                            {{ $t("Leave active signal out of the average") }}
                        </wa-switch>
                        <wa-callout v-for="notice in notices" :key="`notice-${notice.electrode}`"
                            size="s"
                            variant="warning"
                        >
                            <app-icon name="triangle-exclamation" slot="icon"></app-icon>
                            {{ noticeText(notice) }}
                            <wa-button appearance="plain" size="s" @click="leaveOut(notice.homologue)">
                                {{ $t('Leave {electrode} out too', { electrode: labelOf(notice.homologue) }) }}
                            </wa-button>
                        </wa-callout>
                    </template>
                    <template v-if="usesLocal">
                        <h4>{{ $t('Average of the neighbours') }}</h4>
                        <wa-select
                            :label="$t('Weighting')"
                            size="s"
                            :value="weighting"
                            @change="setWeighting"
                        >
                            <wa-option value="equal">{{ $t('Equal weights') }}</wa-option>
                            <wa-option value="inverse-distance">{{ $t('1/distance (Hjorth)') }}</wa-option>
                        </wa-select>
                        <wa-input
                            :label="$t('Neighbours of a new derivation')"
                            max="8"
                            min="1"
                            size="s"
                            type="number"
                            :value="String(neighbourCount)"
                            @change="setNeighbourCount"
                        ></wa-input>
                    </template>
                </div>
            </template>
        </section>
        <!-- Closing with unsaved changes, and deleting. -->
        <div v-if="confirm" class="confirm">
            <p v-if="confirm === 'close'">{{ $t('The montage has changes that are not saved.') }}</p>
            <p v-else-if="confirm === 'reference'">{{ referenceAllWarning }}</p>
            <p v-else>{{ $t('Delete this montage? This cannot be undone.') }}</p>
            <div class="buttons">
                <template v-if="confirm === 'close'">
                    <wa-button size="s" variant="brand" @click="saveAndClose">{{ $t('Save') }}</wa-button>
                    <wa-button size="s" @click="keepForSession">{{ $t('Use for this session') }}</wa-button>
                    <wa-button size="s" variant="danger" @click="discard">{{ $t('Discard') }}</wa-button>
                </template>
                <wa-button v-else-if="confirm === 'reference'" size="s" variant="danger" @click="confirmReferenceAll">
                    {{ $t('Re-reference them') }}
                </wa-button>
                <wa-button v-else size="s" variant="danger" @click="deleteMontage">{{ $t('Delete') }}</wa-button>
                <wa-button appearance="plain" size="s" @click="cancelConfirm">{{ $t('Cancel') }}</wa-button>
            </div>
        </div>
        <footer v-if="view === 'edit' && template">
            <ul v-if="problems.length" class="problems">
                <li v-for="(problem, idx) in problems" :key="`problem-${idx}`">{{ problem }}</li>
            </ul>
            <div class="footer-row">
                <wa-switch
                    :checked="livePreview || undefined"
                    size="s"
                    @change="toggleLivePreview"
                >
                    {{ $t('Show changes as they are made') }}
                </wa-switch>
                <wa-button v-if="!livePreview"
                    :disabled="!canPreview || undefined"
                    size="s"
                    @click="applyPreview"
                >
                    {{ $t('Apply') }}
                </wa-button>
                <span class="storage faint">{{ storageText }}</span>
                <span class="spacer"></span>
                <wa-button v-if="savedId"
                    appearance="plain"
                    size="s"
                    variant="danger"
                    @click="askDelete"
                >
                    {{ $t('Delete') }}
                </wa-button>
                <wa-button v-if="savedId"
                    appearance="plain"
                    :disabled="!canSave || undefined"
                    size="s"
                    @click="saveAsNew"
                >
                    {{ $t('Save as new') }}
                </wa-button>
                <wa-button
                    :disabled="(!justSaved && (!canSave || !dirty)) || undefined"
                    size="s"
                    variant="brand"
                    @click="save"
                >
                    <!-- A tick takes the label's place for a moment after saving, at the label's width. -->
                    <span class="save-label">
                        <span :class="{ hidden: justSaved }">{{ $t('Save') }}</span>
                        <app-icon v-if="justSaved"
                            class="saved-mark"
                            :label="$t('Saved')"
                            name="check"
                            :scale="1.4"
                        ></app-icon>
                    </span>
                </wa-button>
            </div>
            <p v-if="message" class="message faint">{{ message }}</p>
        </footer>
    </div>
</template>

<script lang="ts">
/**
 * The montage editor: a montage of the user's own is started from a kind or from an existing montage, built on a head
 * model, previewed on the open recording and saved to the user's montages.
 *
 * The montage being edited is shown on the recording as the draft montage, which closing the editor removes, putting
 * back the montage that was shown before it unless one was saved. The editor is mounted by the EEG viewer in a window
 * of its own, which asks `mayClose` before the user closes it, so that changes that are not saved are asked about.
 */
import { defineComponent, PropType, ref } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import { Log } from "scoped-event-log"
import type {
    BiosignalChannelTemplate,
    BiosignalLaterality,
    BiosignalMontageGroupedTemplate,
    BiosignalMontageGroupTemplate,
    BiosignalMontageLayoutEntry,
    BiosignalMontageReference,
} from "@epicurrents/core/types"
import { validateMontageTemplate } from "@epicurrents/core/util"
import { getHomologousElectrode, getInverseDistanceWeights, proposeNeighbours } from "@epicurrents/eeg-module"
import { useEegContext } from "../"
import {
    deleteUserMontage,
    getUserMontages,
    getUserMontageStorage,
    onUserMontagesChange,
    saveUserMontage,
    setUserMontagePinned,
    userMontageId,
    type UserMontage,
} from "#store/userMontages"
import { channelLayoutFromSettings } from "#app/views/biosignal/channelLayout"
import { addSessionMontage, DRAFT_MONTAGE, syncUserMontages } from "../userMontages"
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
    moveDerivation,
    pairOf,
    moveGroup,
    referenceFlavour,
    removeDerivation,
    removeGroup,
    renameGroup,
    replaceDerivation,
    setAverageElectrodes,
    templateKind,
    type AverageNotice,
    type MontageDerivation,
    type MontageKind,
    type ReferenceFlavour,
    type ReferenceWeighting,
} from "./model"
import { resolvedTemplate, templateSources } from "./sources"
import MontageHead, { type HeadLink } from "./MontageHead.vue"

/** Milliseconds a change waits for the next before the preview follows it. */
const PREVIEW_DEBOUNCE_MS = 400
/** Milliseconds the Save button shows the montage saved. */
const SAVED_MARK_MS = 1500

/** The kinds of reference, with what choosing one for new derivations means where that needs saying. */
const FLAVOURS = [
    { explained: 'Bipolar: the next electrode clicked', label: 'Bipolar', value: 'bipolar' },
    { label: 'Common average', value: 'average' },
    { label: 'Average of neighbours', value: 'local' },
    { label: 'Recording reference', value: 'common' },
] as { explained?: string, label: string, value: ReferenceFlavour }[]

/** The three kinds of montage, each with a sketch of its typical derivations for the start screen. */
const KINDS = [
    {
        // The left side's chains in blue, the right side's in red.
        color: (from: string) => parseInt(from.replace(/\D/g, '')) % 2 ? 'blue' : 'red',
        description: 'Chains of derivations on each side, all of the left side and then all of the right.',
        label: 'Grouped',
        links: [
            ['fp1', 'f7'], ['f7', 't7'], ['t7', 'p7'], ['p7', 'o1'], ['fp2', 'f8'], ['f8', 't8'], ['t8', 'p8'],
            ['p8', 'o2'],
        ],
        value: 'grouped',
    },
    {
        // A zigzag from side to side, blue from the left and red from the right.
        color: (from: string) => parseInt(from.replace(/\D/g, '')) % 2 ? 'blue' : 'red',
        description: 'The derivations of homologous electrodes in turn: left, right, left, right.',
        label: 'Alternating',
        links: [['fp1', 'fp2'], ['fp2', 'f3'], ['f3', 'f4'], ['f4', 'c3'], ['c3', 'c4']],
        value: 'alternating',
    },
    {
        color: () => 'green',
        description: 'Rows of derivations crossing the head from one side to the other.',
        label: 'Transverse',
        links: [['f7', 'f3'], ['f3', 'fz'], ['fz', 'f4'], ['f4', 'f8'], ['t7', 'c3'], ['c3', 'cz'], ['cz', 'c4'],
            ['c4', 't8']],
        value: 'transverse',
    },
].map(({ color, ...kind }) => ({
    ...kind,
    links: kind.links.map(([from, to]) => ({ color: color(from), from, kind: 'bipolar', to }) as HeadLink),
})) as { description: string, label: string, links: HeadLink[], value: MontageKind }[]

export default defineComponent({
    name: 'MontageEditor',
    components: {
        MontageHead,
    },
    props: {
        /** What to open: `new`, `list`, or the name of a user montage to edit. */
        target: {
            type: String as PropType<string>,
            required: true,
        },
    },
    emits: ['close'],
    setup () {
        const store = useStore()
        const confirm = ref(null as 'close' | 'delete' | 'reference' | null)
        const excludeActive = ref(false)
        const headMode = ref('derive' as 'average' | 'derive' | 'neighbours')
        const kind = ref('grouped' as MontageKind)
        const livePreview = ref(true)
        /** Is the montage just saved, which the Save button shows for a moment. */
        const justSaved = ref(false)
        const justSavedTimer = ref(null as ReturnType<typeof setTimeout> | null)
        const message = ref('')
        const montageBeforeEditor = ref(undefined as string | null | undefined)
        const neighbourCount = ref(4)
        const newReference = ref('bipolar' as ReferenceFlavour)
        const pendingElectrode = ref(null as string | null)
        /** The reference every derivation is to be given, while the reader is asked about the bipolar ones. */
        const pendingReference = ref(null as ReferenceFlavour | null)
        const previewProblems = ref([] as string[])
        const previewTimer = ref(null as ReturnType<typeof setTimeout> | null)
        const savedId = ref(null as string | null)
        const savedTemplate = ref('')
        const selectedDerivation = ref(null as { index: number, key: string } | null)
        const selectedGroup = ref(null as string | null)
        const sourceName = ref('')
        const storeVersion = ref(0)
        const template = ref(null as BiosignalMontageGroupedTemplate | null)
        const unsubscribeStore = ref(null as (() => void) | null)
        const view = ref('start' as 'edit' | 'list' | 'start')
        const weighting = ref('equal' as ReferenceWeighting)
        return {
            confirm,
            excludeActive,
            FLAVOURS,
            headMode,
            KINDS,
            kind,
            livePreview,
            justSaved,
            justSavedTimer,
            message,
            montageBeforeEditor,
            neighbourCount,
            newReference,
            pendingElectrode,
            pendingReference,
            previewProblems,
            previewTimer,
            savedId,
            savedTemplate,
            selectedDerivation,
            selectedGroup,
            sourceName,
            storeVersion,
            template,
            unsubscribeStore,
            view,
            weighting,
            ...useEegContext(store, 'MontageEditor'),
        }
    },
    computed: {
        baseEntries (): { key: string, label: string, selected: boolean }[] {
            const base = this.baseTemplate
            if (!base || !this.template) {
                return []
            }
            const selected = (this.template.layout || []).map(e => typeof e === 'string' ? e : e.name)
            const names = [...new Set((base.groups || []).filter(g => g.channels.some(c => c.modality !== 'meta'))
                                                          .map(g => g.name))]
            const label = (name: string) => base.groups?.find(g => g.name === name)?.label || name
            const entry = (name: string, selected: boolean) => ({ key: name, label: label(name), selected })
            return [
                ...selected.filter(name => names.includes(name)).map(name => entry(name, true)),
                ...names.filter(name => !selected.includes(name)).map(name => entry(name, false)),
            ]
        },
        baseLabel (): string {
            const label = this.baseTemplate?.label || this.template?.base || ''
            return this.sources.find(s => s.template.name === this.template?.base)?.isUser ? label : this.$t(label)
        },
        baseTemplate (): BiosignalMontageGroupedTemplate | null {
            const base = this.template?.base
            return base ? this.sources.find(s => s.template.name === base)?.template || null : null
        },
        canPreview (): boolean {
            return !!this.finished && this.validation.template !== null
        },
        canSave (): boolean {
            return this.canPreview && !!this.template?.label.trim()
        },
        dirty (): boolean {
            return !!this.template && JSON.stringify(this.finished) !== this.savedTemplate
        },
        /** The setup's EEG electrodes, which are the ones a derivation can be made of. */
        electrodes (): { label: string, laterality: BiosignalLaterality, name: string }[] {
            return (this.RESOURCE?.setup?.channels || [])
                .filter(c => c.modality === 'eeg')
                .map(c => ({ label: c.label || c.name, laterality: c.laterality, name: c.name }))
        },
        excludesActive (): boolean {
            const averaged = this.derivations.filter(d => referenceFlavour(d.reference) === 'average')
            return averaged.length > 0
                   && averaged.every(d => (d.reference as { excludeActive?: boolean }).excludeActive === true)
        },
        derivations (): MontageDerivation[] {
            return (this.template?.groups || []).flatMap(g => g.channels as MontageDerivation[])
        },
        /**
         * How many EEG derivations the reader has given a bipolar reference, the mirror images in contralateral chains
         * not counted, since they follow the lateral ones.
         */
        editedBipolarCount (): number {
            return (this.template?.groups || [])
                .filter(g => !this.isSecondOfPair(g))
                .flatMap(g => g.channels as MontageDerivation[])
                .filter(c => c.modality === 'eeg' && referenceFlavour(c.reference) === 'bipolar')
                .length
        },
        finished (): BiosignalMontageGroupedTemplate | null {
            return this.template ? finishTemplate(this.template) : null
        },
        headHint (): string {
            if (this.headMode === 'average') {
                return this.$t('Click an electrode to put it in the common average or leave it out.')
            }
            if (this.headMode === 'neighbours') {
                return this.$t(
                    'Click an electrode to add it to the neighbours of the selected derivation or remove it.'
                )
            }
            if (!this.selectedGroup) {
                return this.$t('Add or select a chain to add derivations to.')
            }
            if (this.newReference !== 'bipolar') {
                return this.$t('Click an electrode to add its derivation.')
            }
            if (this.pendingElectrode) {
                return this.$t('Click the reference electrode of {electrode}.', {
                    electrode: this.labelOf(this.pendingElectrode),
                })
            }
            return this.$t('Click the active electrode, then its reference; the chain goes on from there.')
        },
        headLinks (): HeadLink[] {
            const links = [] as HeadLink[]
            for (const group of this.template?.groups || []) {
                // A pair is drawn as the grouped sketch draws it, the lateral chain blue and the contralateral red,
                // dashed since it follows the lateral one; whichever side the lateral chain is on.
                const pair = pairOf(this.template!, groupKey(group))
                const style = pair ? { color: pair.first ? 'blue' : 'red', dashed: !pair.first } as const : {}
                for (const chan of group.channels as MontageDerivation[]) {
                    if (referenceFlavour(chan.reference) === 'bipolar') {
                        const to = (chan.reference as string[])[0]
                        links.push({ ...style, from: chan.active, kind: 'bipolar', to })
                    }
                }
            }
            const selected = this.selectedChannel
            if (selected && referenceFlavour(selected.reference) === 'local') {
                for (const electrode of this.localElectrodes(selected.reference)) {
                    links.push({ from: selected.active, kind: 'reference', to: electrode })
                }
            }
            return links
        },
        headMarks (): Record<string, string[]> {
            const marks = {} as Record<string, string[]>
            const mark = (electrode: string, cls: string) => {
                (marks[electrode] ||= []).push(cls)
            }
            for (const chan of this.derivations) {
                mark(chan.active, 'used')
            }
            if (this.headMode === 'average' || this.usesAverage) {
                const average = new Set(averageElectrodesOf(this.template!))
                for (const electrode of this.electrodes) {
                    if (this.headMode === 'average') {
                        mark(electrode.name, average.has(electrode.name) ? 'in-average' : 'left-out')
                    }
                }
                for (const notice of this.notices) {
                    mark(notice.homologue, 'notice')
                }
            }
            const selected = this.selectedChannel
            if (selected) {
                mark(selected.active, 'selected')
                if (referenceFlavour(selected.reference) === 'local') {
                    for (const electrode of this.localElectrodes(selected.reference)) {
                        mark(electrode, 'neighbour')
                    }
                }
            }
            if (this.pendingElectrode) {
                mark(this.pendingElectrode, 'pending')
            }
            return marks
        },
        notices () {
            return this.template ? averageNotices(this.template, getHomologousElectrode) : []
        },
        problems (): string[] {
            return [...new Set([...this.validation.problems, ...this.previewProblems])]
        },
        referenceAllWarning (): string {
            const count = this.editedBipolarCount
            return count === 1
                 ? this.$t('One derivation is bipolar and would lose its reference electrode.')
                 : this.$t('{count} derivations are bipolar and would lose their reference electrodes.', { count })
        },
        selectedBaseCount (): number {
            return this.baseEntries.filter(e => e.selected).length
        },
        selectedChannel (): MontageDerivation | null {
            const selected = this.selectedDerivation
            const group = selected ? this.template?.groups?.find(g => groupKey(g) === selected.key) : null
            return (group?.channels[selected!.index] as MontageDerivation | undefined) || null
        },
        selectedIsLocal (): boolean {
            return !!this.selectedChannel && referenceFlavour(this.selectedChannel.reference) === 'local'
        },
        selectedSource () {
            return this.sources.find(s => s.template.name === this.sourceName) || null
        },
        setupName (): string {
            return this.RESOURCE?.setup?.name || ''
        },
        /**
         * The group of polygraphic signals the shipped montages of the setup show: a group of derivations that are
         * neither EEG nor meta channels, such as respiration, EOG and EKG.
         */
        polygraphicSource (): BiosignalMontageGroupTemplate | null {
            for (const source of this.sources) {
                if (source.isUser) {
                    continue
                }
                const group = source.template.groups?.find(g => g.channels.length
                    && g.channels.every(c => c.modality !== 'eeg' && c.modality !== 'meta'))
                if (group) {
                    return group
                }
            }
            return null
        },
        /** The polygraphic signals that can be added, each named with its electrodes when it is a derivation. */
        polygraphicSignals (): { channel: BiosignalChannelTemplate, label: string, value: string }[] {
            return (this.polygraphicSource?.channels || []).map((channel, idx) => {
                const chan = channel as MontageDerivation
                const reference = Array.isArray(chan.reference) ? chan.reference.filter(r => typeof r === 'string') : []
                const label = reference.length
                            ? `${chan.label} (${[chan.active, ...reference].map(e => e.toUpperCase()).join('-')})`
                            : chan.label || chan.name
                return { channel, label, value: String(idx) }
            })
        },
        /**
         * The group selected in the list, when it is a group of polygraphic signals: one with no side, and none of the
         * meta channels, such as annotations, that a group is never drawn for.
         */
        selectedPolygraphicGroup (): BiosignalMontageGroupTemplate | null {
            const group = this.template?.groups?.find(g => groupKey(g) === this.selectedGroup)
            const polygraphic = group?.laterality === '' && !group.crossing
                             && group.channels.every(c => c.modality !== 'meta')
            return polygraphic ? group : null
        },
        sources () {
            // The user's montages are read again when they change.
            void this.storeVersion
            return templateSources(this.setupName)
        },
        storageText (): string {
            void this.storeVersion
            const storage = getUserMontageStorage()
            if (storage.account) {
                return storage.browser
                     ? this.$t('Montages are saved in this browser and to your account.')
                     : this.$t('Montages are saved to your account.')
            }
            return storage.browser
                 ? this.$t('Montages are saved in this browser.')
                 : this.$t(
                       'Montages are kept until this page is closed, since this browser does not let them be stored.'
                   )
        },
        userMontages (): UserMontage[] {
            void this.storeVersion
            return getUserMontages()
        },
        usesAverage (): boolean {
            return this.derivations.some(d => referenceFlavour(d.reference) === 'average')
        },
        usesLocal (): boolean {
            return this.newReference === 'local'
                   || this.derivations.some(d => referenceFlavour(d.reference) === 'local')
        },
        validation () {
            if (!this.finished) {
                return { problems: [] as string[], template: null }
            }
            // A montage is for the setup rather than one recording, so the setup's channels this recording lacks count.
            const setup = this.RESOURCE?.setup
            const known = [...(setup?.channels || []), ...(setup?.missingChannels || [])].map(c => c.name)
            const result = validateMontageTemplate(this.finished, known)
            const empty = !this.finished.base && !this.finished.groups?.length
            return empty ? { problems: [this.$t('The montage has no derivations yet.')], template: null } : result
        },
    },
    watch: {
        template: {
            deep: true,
            handler () {
                if (this.template) {
                    // The second chain of a pair follows every change to the first.
                    const aligned = alignPairs(this.template, getHomologousElectrode, this.labelOf)
                    if (JSON.stringify(aligned) !== JSON.stringify(this.template)) {
                        this.template = aligned
                        return
                    }
                }
                if (this.livePreview && this.view === 'edit') {
                    this.schedulePreview()
                }
            },
        },
    },
    methods: {
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        /**
         * Add a chain: a pair of chains, one on each side; a chain on the midline; or a row crossing it.
         * @param type - The kind of chain to add.
         */
        addChain (type: 'crossing' | 'midline' | 'pair') {
            if (!this.template) {
                return
            }
            const count = (this.template.groups?.length || 0) + 1
            const props = type === 'pair'
                        ? { label: this.$t('Chain {n}', { n: count }), laterality: 's' as const, paired: true }
                        : type === 'crossing'
                        ? { crossing: true, label: this.$t('Row {n}', { n: count }), laterality: 'z' as const }
                        : { label: this.$t('Midline {n}', { n: count }), laterality: 'z' as const }
            const added = addGroup(this.template, props)
            this.template = added.template
            this.selectGroup(added.key)
        },
        /** Add a derivation to the selected chain; the chain's pair follows it as its mirror image. */
        addToSelectedGroup (derivation: MontageDerivation) {
            const key = this.selectedGroup
            const group = key ? this.template?.groups?.find(g => groupKey(g) === key) : null
            if (!this.template || !key || !group) {
                return
            }
            const laterality = this.sideOf(derivation.active)
            this.template = addDerivation(this.template, key, { ...derivation, laterality })
        },
        /** Show the draft on the recording now. */
        async applyPreview () {
            if (this.previewTimer) {
                clearTimeout(this.previewTimer)
                this.previewTimer = null
            }
            if (!this.canPreview || !this.finished || !this.RESOURCE) {
                return
            }
            if (this.savedId && !this.dirty) {
                // The saved montage shows the template as it is.
                return
            }
            const hadDraft = this.RESOURCE.montages.some(m => m.name === DRAFT_MONTAGE)
            const { montage, problems } = await this.RESOURCE.setDraftMontage(this.setupName, this.finished)
            this.previewProblems = problems
            if (!montage) {
                return
            }
            if (!hadDraft) {
                montage.setChannelLayout(channelLayoutFromSettings(this.SETTINGS))
            }
            if (this.RESOURCE.activeMontage?.name !== DRAFT_MONTAGE) {
                await this.showMontage(DRAFT_MONTAGE)
            }
        },
        askDelete () {
            this.confirm = 'delete'
        },
        /** Give every derivation the reference the reader confirmed, bipolar ones included. */
        confirmReferenceAll () {
            const flavour = this.pendingReference
            this.confirm = null
            this.pendingReference = null
            if (this.template && flavour) {
                this.template = applyReferenceToAll(this.template, active => this.referenceFor(active, flavour),
                                                    this.labelOf)
            }
        },
        /** Can the signal be added: a polygraphic group is selected and does not have it yet. */
        canAddSignal (channel: BiosignalChannelTemplate) {
            return !!this.selectedPolygraphicGroup?.channels.every(c => c.name !== channel.name)
        },
        cancelConfirm () {
            this.confirm = null
            this.pendingReference = null
        },
        canUseFlavour (flavour: ReferenceFlavour, chan: BiosignalChannelTemplate) {
            // A crossing chain is reversed by swapping its electrodes, which only a bipolar derivation has.
            const group = this.template?.groups?.find(g => g.channels.includes(chan))
            return !group?.crossing || flavour === 'bipolar'
        },
        clickElectrode (electrode: string) {
            if (!this.template) {
                return
            }
            if (this.headMode === 'average') {
                const included = averageElectrodesOf(this.template).includes(electrode)
                this.template = setAverageElectrodes(this.template, [electrode], !included)
                return
            }
            if (this.headMode === 'neighbours') {
                this.toggleNeighbour(electrode)
                return
            }
            if (!this.selectedGroup) {
                this.addChain(this.kind === 'transverse' ? 'crossing' : 'midline')
            }
            if (this.newReference !== 'bipolar') {
                this.addToSelectedGroup(createDerivation(electrode, this.referenceFor(electrode, this.newReference),
                                                         this.labelOf))
                return
            }
            if (!this.pendingElectrode) {
                this.pendingElectrode = electrode
                return
            }
            if (this.pendingElectrode !== electrode) {
                this.addToSelectedGroup(createDerivation(this.pendingElectrode, [electrode], this.labelOf))
            }
            // A chain goes on from its last electrode.
            this.pendingElectrode = electrode
        },
        /**
         * Remove the draft from the recording. While the draft is shown, the montage shown before the editor comes
         * back, or the saved montage when `restore` is not set and there is one, so that the recording does not fall
         * back to its raw signals.
         */
        async closeDraft (restore = true) {
            if (this.RESOURCE?.activeMontage?.name === DRAFT_MONTAGE) {
                const saved = this.savedId ? `user:${this.savedId}` : undefined
                const back = !restore && saved ? saved : this.montageBeforeEditor
                if (back !== undefined) {
                    await this.showMontage(back)
                }
            }
            await this.RESOURCE?.setDraftMontage(this.setupName, null)
        },
        deleteDerivation (key: string, index: number) {
            if (this.template) {
                this.template = removeDerivation(this.template, key, index)
                this.selectedDerivation = null
            }
        },
        /** Remove a chain, with its pair. */
        deleteGroup (key: string) {
            if (this.template) {
                const pair = pairOf(this.template, key)
                this.template = removeGroup(this.template, key)
                if (pair) {
                    this.template = removeGroup(this.template, pair.key)
                }
                if (this.selectedGroup === key || this.selectedGroup === pair?.key) {
                    this.selectedGroup = null
                    this.selectedDerivation = null
                }
            }
        },
        async deleteMontage () {
            this.confirm = null
            const id = this.savedId
            if (!id) {
                return
            }
            const name = `user:${id}`
            if (this.RESOURCE?.activeMontage?.name === name || this.RESOURCE?.activeMontage?.name === DRAFT_MONTAGE) {
                const back = this.montageBeforeEditor === name ? null : this.montageBeforeEditor ?? null
                await this.showMontage(back)
            }
            await this.RESOURCE?.setDraftMontage(this.setupName, null)
            deleteUserMontage(id)
            this.savedId = null
            this.template = null
            this.view = 'list'
        },
        async discard () {
            this.confirm = null
            await this.closeDraft()
            this.$emit('close')
        },
        /**
         * Open one of the user's montages for editing.
         * @param id - The montage's id.
         */
        editMontage (id: string) {
            const montage = getUserMontages().find(m => m.id === id)
            if (!montage) {
                return
            }
            this.savedId = id
            this.openTemplate(montage.template)
            this.savedTemplate = JSON.stringify(finishTemplate(this.template!))
        },
        flavourOf (chan: BiosignalChannelTemplate) {
            return referenceFlavour((chan as MontageDerivation).reference)
        },
        groupClasses (group: BiosignalMontageGroupTemplate) {
            return ['group', { second: this.isSecondOfPair(group), selected: groupKey(group) === this.selectedGroup }]
        },
        groupKey,
        /** Is the group the second chain of a pair, which mirrors the first. */
        isSecondOfPair (group: BiosignalMontageGroupTemplate) {
            return this.template ? pairOf(this.template, groupKey(group))?.first === false : false
        },
        isSelectedDerivation (key: string, index: number) {
            return this.selectedDerivation?.key === key && this.selectedDerivation.index === index
        },
        /** Keep the draft on the recording as a montage of this session, and close. */
        async keepForSession () {
            this.confirm = null
            if (!this.finished || !this.RESOURCE || !this.canPreview) {
                return
            }
            const name = addSessionMontage(this.RESOURCE, this.setupName, this.finished)
            await syncUserMontages(this.RESOURCE, () => channelLayoutFromSettings(this.SETTINGS))
            await this.showMontage(name)
            await this.closeDraft(false)
            this.$emit('close')
        },
        labelOf (electrode: string) {
            return this.electrodes.find(e => e.name === electrode)?.label || electrode
        },
        leaveOut (electrode: string) {
            if (this.template) {
                this.template = setAverageElectrodes(this.template, [electrode], false)
            }
        },
        leaveOutFrontopolars () {
            if (this.template) {
                const frontopolar = this.electrodes.filter(e => /^fp[12]$/i.test(e.label)).map(e => e.name)
                this.template = setAverageElectrodes(this.template, frontopolar, false)
            }
        },
        /** The electrodes a local reference averages. */
        localElectrodes (reference: BiosignalMontageReference) {
            if (Array.isArray(reference) || reference.type !== 'local') {
                return [] as string[]
            }
            return reference.electrodes.map(e => Array.isArray(e) ? e[0] : e)
        },
        moveBaseEntry (key: string, delta: number) {
            if (!this.template?.layout) {
                return
            }
            const layout = [...this.template.layout]
            const index = layout.findIndex(e => (typeof e === 'string' ? e : e.name) === key)
            const target = index + delta
            if (index < 0 || target < 0 || target >= layout.length) {
                return
            }
            const [entry] = layout.splice(index, 1)
            layout.splice(target, 0, entry)
            this.template = { ...this.template, layout }
        },
        moveDerivationBy (key: string, index: number, delta: number) {
            if (this.template) {
                this.template = moveDerivation(this.template, key, index, delta)
                this.selectedDerivation = { index: index + delta, key }
            }
        },
        moveGroupBy (key: string, delta: number) {
            if (this.template) {
                this.template = moveGroup(this.template, key, delta)
            }
        },
        /**
         * Where a chain stands: the lateral chain of a pair and its contralateral mirror image, named without a side
         * since which side each is shown on is up to the display settings, or on the midline.
         * @param group - The chain.
         */
        positionLabel (group: BiosignalMontageGroupTemplate) {
            const pair = this.template ? pairOf(this.template, groupKey(group)) : null
            return pair ? (pair.first ? 'Lateral' : 'Contralateral')
                 : group.laterality === 'z' && !group.crossing ? 'Midline'
                 : ''
        },
        /** The reference of a new derivation of the given kind for an active electrode. */
        referenceFor (active: string, flavour: ReferenceFlavour): BiosignalMontageReference {
            if (flavour === 'average') {
                return this.excludeActive ? { excludeActive: true, type: 'average' } : { type: 'average' }
            }
            if (flavour === 'local') {
                const neighbours = proposeNeighbours(active, this.electrodes.map(e => e.name), {
                    count: this.neighbourCount,
                })
                return { electrodes: this.weighted(active, neighbours), type: 'local' }
            }
            return []
        },
        /**
         * Give every EEG derivation one kind of reference. Bipolar derivations lose their reference electrodes, which
         * would be laborious to click in again, so when there are any the reader is asked first.
         * @param flavour - The kind of reference.
         */
        referenceAll (flavour: ReferenceFlavour) {
            if (!this.template) {
                return
            }
            if (this.editedBipolarCount) {
                this.pendingReference = flavour
                this.confirm = 'reference'
                return
            }
            this.template = applyReferenceToAll(this.template, active => this.referenceFor(active, flavour),
                                                this.labelOf)
        },
        renameGroupFrom (event: Event, key: string) {
            if (this.template) {
                this.template = renameGroup(this.template, key, (event.target as HTMLInputElement).value)
            }
        },
        /** Can the editor close now; when changes are not saved, it asks about them instead and stays open. */
        mayClose () {
            if (this.view === 'edit' && this.dirty && this.derivations.length) {
                this.confirm = 'close'
                return false
            }
            return true
        },
        /** Save the montage, as the one it was opened as, or as a new one if it has not been saved. */
        save () {
            // The button stays clickable while it shows the montage saved, with nothing new to save.
            if (!this.dirty && this.savedId) {
                return
            }
            return this.writeMontage(false)
        },
        async saveAndClose () {
            this.confirm = null
            await this.writeMontage(false)
            if (!this.dirty) {
                this.$emit('close')
            }
        },
        saveAsNew () {
            return this.writeMontage(true)
        },
        schedulePreview () {
            if (this.previewTimer) {
                clearTimeout(this.previewTimer)
            }
            this.previewTimer = setTimeout(() => {
                this.applyPreview().catch((error: unknown) => {
                    Log.warn(`Previewing the montage failed: ${error}.`, this.$options.name!)
                })
            }, PREVIEW_DEBOUNCE_MS)
        },
        selectDerivation (key: string, index: number) {
            this.selectedGroup = key
            this.selectedDerivation = { index, key }
        },
        /** Select a chain to add derivations to; the second chain of a pair selects the first, where it is edited. */
        selectGroup (selected: string) {
            const pair = this.template ? pairOf(this.template, selected) : null
            const key = pair && !pair.first ? pair.key : selected
            if (this.selectedGroup !== key) {
                this.pendingElectrode = null
            }
            this.selectedGroup = key
        },
        /**
         * Add a polygraphic signal to the selected polygraphic group, or a new empty group for them.
         * @param event - The menu's selection, whose value is the signal's index or `new`.
         */
        selectPolygraphic (event: CustomEvent<{ item: HTMLElement & { value?: string } }>) {
            const value = event.detail.item.value
            if (!this.template || !value) {
                return
            }
            if (value === 'new') {
                const added = addGroup(this.template, { label: this.$t('Polygraphic'), laterality: '' })
                this.template = added.template
                this.selectGroup(added.key)
                return
            }
            const signal = this.polygraphicSignals.find(s => s.value === value)
            const group = this.selectedPolygraphicGroup
            if (signal && group && this.canAddSignal(signal.channel)) {
                const channel = JSON.parse(JSON.stringify(signal.channel)) as MontageDerivation
                this.template = addDerivation(this.template, groupKey(group), channel)
            }
        },
        selectSource (event: Event) {
            this.sourceName = (event.target as HTMLSelectElement).value
        },
        setDerivationReference (event: Event, key: string, index: number) {
            const flavour = (event.target as HTMLSelectElement).value as ReferenceFlavour
            const group = this.template?.groups?.find(g => groupKey(g) === key)
            const chan = group?.channels[index] as MontageDerivation | undefined
            if (!this.template || !chan || flavour === referenceFlavour(chan.reference)) {
                return
            }
            let reference: BiosignalMontageReference
            if (flavour === 'bipolar') {
                // The nearest electrode stands in until the reader picks the one they want.
                const nearest = proposeNeighbours(chan.active, this.electrodes.map(e => e.name), { count: 1 })
                if (!nearest.length) {
                    return
                }
                reference = [nearest[0]]
            } else {
                reference = this.referenceFor(chan.active, flavour)
            }
            this.template = replaceDerivation(this.template, key, index, createDerivation(chan.active, reference,
                                                                                         this.labelOf, chan))
        },
        setHeadMode (event: Event) {
            this.headMode = (event.target as HTMLInputElement).value as typeof this.headMode
            this.pendingElectrode = null
        },
        setKind (event: Event) {
            this.kind = (event.target as HTMLSelectElement).value as MontageKind
            if (this.template) {
                this.template = changeKind(this.template, this.kind)
            }
        },
        setLabel (event: Event) {
            if (this.template) {
                this.template = { ...this.template, label: (event.target as HTMLInputElement).value }
            }
        },
        setNeighbourCount (event: Event) {
            const count = parseInt((event.target as HTMLInputElement).value)
            this.neighbourCount = Number.isFinite(count) ? Math.max(1, Math.min(8, count)) : 4
        },
        setNewReference (event: Event) {
            this.newReference = (event.target as HTMLSelectElement).value as ReferenceFlavour
            this.pendingElectrode = null
        },
        setupLabel (setup: string) {
            return this.$t(setup.split(':')[1] || setup)
        },
        setWeighting (event: Event) {
            this.weighting = (event.target as HTMLSelectElement).value as ReferenceWeighting
            if (!this.template) {
                return
            }
            // The weighting applies to every individual average of the montage.
            this.template = applyReferenceToAll(this.template, active => {
                const chan = this.derivations.find(d => d.active === active)
                if (!chan || referenceFlavour(chan.reference) !== 'local') {
                    return chan?.reference ?? []
                }
                return { electrodes: this.weighted(active, this.localElectrodes(chan.reference)), type: 'local' }
            }, this.labelOf)
        },
        showList () {
            this.view = 'list'
        },
        showStart () {
            this.view = 'start'
        },
        /**
         * Show a montage on the recording and wait for it to be shown. The editor removes the draft right after it
         * switches away from it, and removing the montage still shown would show the raw signals in between.
         * @param name - Name of the montage, or null for the raw signals.
         */
        async showMontage (name: string | null) {
            await this.RESOURCE?.setActiveMontage(name)
        },
        /** The side of the head an electrode is on. */
        sideOf (electrode: string): BiosignalLaterality {
            return this.electrodes.find(e => e.name === electrode)?.laterality || ''
        },
        /** Show the montage saved on the Save button for a moment. */
        showSaved () {
            if (this.justSavedTimer) {
                clearTimeout(this.justSavedTimer)
            }
            this.justSaved = true
            this.justSavedTimer = setTimeout(() => {
                this.justSaved = false
                this.justSavedTimer = null
            }, SAVED_MARK_MS)
        },
        startFromBase () {
            const source = this.selectedSource
            if (!source?.isBase) {
                return
            }
            const drawn = (source.template.groups || []).filter(g => g.channels.some(c => c.modality !== 'meta'))
            const names = [...new Set(drawn.map(g => g.name))]
            this.savedId = null
            this.openTemplate({
                base: source.template.name,
                description: '',
                electrodes: [],
                label: this.$t('{montage}, selected groups', {
                    montage: source.isUser ? source.label : this.$t(source.label),
                }),
                layout: names,
                name: 'user:new',
                reference: source.template.reference,
            } as BiosignalMontageGroupedTemplate)
        },
        startFromCopy () {
            const source = this.selectedSource
            const resolved = source ? resolvedTemplate(this.setupName, source.template) : null
            if (!source || !resolved) {
                return
            }
            const { base: _base, ...copy } = resolved
            this.savedId = null
            this.openTemplate({
                ...copy,
                // Groups no one draws, such as the annotation channel, are the setup's business, not the montage's.
                groups: (copy.groups || []).filter(g => g.channels.some(c => c.modality !== 'meta')),
                label: this.$t('Copy of {montage}', { montage: source.isUser ? source.label : this.$t(source.label) }),
                name: 'user:new',
            })
        },
        startNew (kind: MontageKind) {
            this.savedId = null
            this.openTemplate(createTemplate(kind, this.$t('My montage')))
            this.kind = kind
        },
        toggleBaseEntry (key: string) {
            if (!this.template) {
                return
            }
            const layout = (this.template.layout || []) as BiosignalMontageLayoutEntry[]
            const has = layout.some(e => (typeof e === 'string' ? e : e.name) === key)
            this.template = {
                ...this.template,
                layout: has ? layout.filter(e => (typeof e === 'string' ? e : e.name) !== key) : [...layout, key],
            }
        },
        toggleExcludeActive () {
            this.excludeActive = !this.excludesActive
            this.referenceAllAverage()
        },
        toggleLivePreview () {
            this.livePreview = !this.livePreview
            if (this.livePreview) {
                this.schedulePreview()
            }
        },
        toggleNeighbour (electrode: string) {
            const selected = this.selectedDerivation
            const chan = this.selectedChannel
            if (!this.template || !selected || !chan || referenceFlavour(chan.reference) !== 'local'
                || electrode === chan.active) {
                return
            }
            const current = this.localElectrodes(chan.reference)
            const next = current.includes(electrode) ? current.filter(e => e !== electrode) : [...current, electrode]
            const reference = {
                electrodes: this.weighted(chan.active, next), type: 'local',
            } as BiosignalMontageReference
            this.template = replaceDerivation(this.template, selected.key, selected.index,
                                              createDerivation(chan.active, reference, this.labelOf, chan))
        },
        pinIcon (montage: UserMontage) {
            return montage.pinnedAt === null ? 'thumbtack' : 'thumbtack-slash'
        },
        pinLabel (montage: UserMontage) {
            return montage.pinnedAt === null ? this.$t('Pin to the menu') : this.$t('Unpin')
        },
        togglePinned (id: string) {
            const montage = getUserMontages().find(m => m.id === id)
            if (montage) {
                setUserMontagePinned(id, montage.pinnedAt === null)
            }
        },
        noticeText (notice: AverageNotice) {
            // The key is a sentence a translator reads whole, so it stays on one line.
            return this.$t(
                '{electrode} is left out of the average but {homologue} is not, so the average leans to the side of {homologue}.',
                { electrode: this.labelOf(notice.electrode), homologue: this.labelOf(notice.homologue) },
            )
        },
        /** Open a template for editing, with nothing selected. */
        openTemplate (template: BiosignalMontageGroupedTemplate) {
            this.template = groupsInLayoutOrder(template)
            this.kind = templateKind(template)
            this.savedTemplate = ''
            this.selectedGroup = template.groups?.length ? groupKey(template.groups[0]) : null
            this.selectedDerivation = null
            this.pendingElectrode = null
            this.headMode = 'derive'
            this.message = ''
            this.previewProblems = []
            this.view = 'edit'
        },
        /** Apply the current "own electrode" choice to every derivation referenced to the average. */
        referenceAllAverage () {
            if (!this.template) {
                return
            }
            this.template = applyReferenceToAll(this.template, active => {
                const chan = this.derivations.find(d => d.active === active)
                if (!chan || referenceFlavour(chan.reference) !== 'average') {
                    return chan?.reference ?? []
                }
                return this.referenceFor(active, 'average')
            }, this.labelOf)
        },
        /** Neighbours with the weights of the chosen weighting. */
        weighted (active: string, neighbours: string[]) {
            return this.weighting === 'inverse-distance'
                 ? getInverseDistanceWeights(active, neighbours)
                 : neighbours
        },
        /**
         * Store the montage and show it on the recording in place of the draft.
         * @param asNew - Save it as a new montage even if it was opened as a saved one; a flag, never an event.
         */
        async writeMontage (asNew: boolean) {
            if (!this.finished || !this.canSave || !this.RESOURCE) {
                return
            }
            const result = saveUserMontage({
                id: asNew ? undefined : this.savedId || undefined,
                setup: this.setupName,
                template: this.finished,
            })
            if ('error' in result) {
                this.message = this.$t(result.error)
                return
            }
            this.savedId = result.montage.id
            this.template = { ...this.template!, name: result.montage.template.name }
            this.savedTemplate = JSON.stringify(finishTemplate(this.template))
            await syncUserMontages(this.RESOURCE, () => channelLayoutFromSettings(this.SETTINGS))
            await this.showMontage(result.montage.template.name)
            await this.RESOURCE.setDraftMontage(this.setupName, null)
            this.message = ''
            this.showSaved()
        },
    },
    beforeMount () {
        this.$store.dispatch('add-component-styles', { component: this.$options.name, styles: this.$options.__scopeId })
    },
    mounted () {
        const active = this.RESOURCE?.activeMontage?.name ?? null
        this.montageBeforeEditor = active === DRAFT_MONTAGE ? undefined : active
        this.unsubscribeStore = onUserMontagesChange(() => {
            this.storeVersion++
        })
        if (this.target === 'list') {
            this.view = 'list'
        } else if (this.target !== 'new') {
            const id = userMontageId(this.target)
            if (id && getUserMontages().some(m => m.id === id)) {
                this.editMontage(id)
            } else {
                this.view = 'list'
            }
        }
    },
    beforeUnmount () {
        if (this.previewTimer) {
            clearTimeout(this.previewTimer)
        }
        if (this.justSavedTimer) {
            clearTimeout(this.justSavedTimer)
        }
        this.unsubscribeStore?.()
        // An editor leaves no draft behind on its recording, whichever way it closes; a montage saved and not changed
        // since stays shown.
        if (this.RESOURCE?.montages.some(m => m.name === DRAFT_MONTAGE)) {
            this.closeDraft(!this.savedId || this.dirty).catch((error: unknown) => {
                Log.warn(`Removing the draft montage failed: ${error}.`, this.$options.name!)
            })
        }
    },
})
</script>

<style scoped>
[data-component="montage-editor"] {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    height: 100%;
    min-height: 0;
    position: relative;
    color: var(--epicv-text-main);
}
/* Web Awesome's native styles size headings for a page and space paragraphs; the editor is a panel laid out by gaps. */
h3, h4 {
    margin: 0.75rem 0 0.5rem 0;
    font-size: 1rem;
    font-weight: 600;
    line-height: 1.3;
}
h4 {
    margin-bottom: 0.25rem;
    font-size: 0.9rem;
}
    h3:first-child, h4:first-child {
        margin-top: 0;
    }
p {
    margin: 0;
}
.faint {
    color: var(--epicv-text-faint);
}
.kinds {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
}
    /* A native button, which Web Awesome gives a control's fixed height, one centred line and margins. */
    .kind {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        justify-content: flex-start;
        gap: 0.25rem;
        height: auto;
        margin: 0;
        padding: 0.75rem;
        line-height: 1.4;
        white-space: normal;
        border: 1px solid var(--epicv-border);
        border-radius: 0.25rem;
        background: var(--wa-color-surface-raised);
        color: inherit;
        cursor: pointer;
        font: inherit;
        text-align: left;
    }
    .kind:hover, .kind:focus-visible {
        border-color: var(--wa-color-brand-fill-loud);
    }
    .kind [data-component="montage-head"] {
        height: 7rem;
    }
    .kind strong {
        font-size: 0.95rem;
    }
    .kind span {
        color: var(--epicv-text-faint);
        font-size: 0.85rem;
    }
.from-existing, .start-footer, .apply-all, .footer-row, .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}
.start-footer {
    margin-top: 1rem;
}
.list ul, .base-groups ul {
    margin: 0;
    padding: 0;
    list-style: none;
}
    .list li, .base-groups li {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.25rem 0;
        border-bottom: 1px solid var(--epicv-border-faint);
    }
    .list .label {
        flex: 1 1 auto;
    }
/*
 * One grid of three columns: the head and the chains share the first two under the name, the electrode choice and the
 * chain buttons, and the third holds the kind and the reference, as narrow as its lead line allows.
 */
.edit {
    display: grid;
    flex: 1 1 auto;
    gap: 0.5rem 0.75rem;
    grid-template-columns: minmax(14rem, 1fr) minmax(16rem, 1.2fr) min-content;
    grid-template-rows: auto auto auto minmax(0, 1fr);
    min-height: 0;
}
    .edit > .name, .edit > .head-mode, .edit > .group-actions {
        grid-column: 1 / 3;
    }
    .edit > .kind-select {
        grid-column: 3;
        grid-row: 1;
        align-self: end;
    }
    .edit > .base-groups {
        grid-column: 1 / -1;
    }
    .edit > .head-pane {
        grid-column: 1;
        grid-row: 4;
    }
    .edit > .groups-pane {
        grid-column: 2;
        grid-row: 4;
    }
    .edit > .reference-pane {
        grid-column: 3;
        grid-row: 2 / 5;
        overflow-y: auto;
    }
/* The electrode choice and the chain buttons are toolbars, one line each and lower than a form's controls. */
.head-mode, .group-actions {
    --wa-form-control-padding-block: 0.3em;
    --wa-form-control-height: round(
        calc(2 * var(--wa-form-control-padding-block) + 1em * var(--wa-form-control-value-line-height)),
        1px
    );
}
.head-mode::part(form-control) {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}
.head-mode::part(form-control-label) {
    margin: 0;
    white-space: nowrap;
}
.head-mode::part(radios) {
    flex-wrap: nowrap;
}
.head-pane, .groups-pane, .reference-pane {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-height: 0;
}
    .head {
        flex: 1 1 auto;
        min-height: 12rem;
    }
    .hint {
        margin: 0;
        font-size: 0.85rem;
    }
    .reference-pane > p {
        font-size: 0.85rem;
        white-space: nowrap;
    }
    .new-derivation {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }
.group-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}
    .polygraphic-menu wa-dropdown-item {
        font-size: 0.85rem;
    }
.groups {
    flex: 1 1 auto;
    min-height: 0;
}
    .group {
        margin-bottom: 0.5rem;
        padding: 0.25rem;
        border: 1px solid var(--epicv-border-faint);
        border-radius: 0.25rem;
    }
    .group.selected {
        border-color: var(--wa-color-brand-fill-loud);
    }
    /*
     * Web Awesome works a control's height out from its padding once, at the root, so a tighter row sets both. The
     * rows are dense lists, where a control of the usual height would show only a few derivations at a time.
     */
    .group-header, .derivation {
        --wa-form-control-padding-block: 0.2em;
        --wa-form-control-padding-inline: 0.5em;
        --wa-form-control-height: round(
            calc(2 * var(--wa-form-control-padding-block) + 1em * var(--wa-form-control-value-line-height)),
            1px
        );
        display: flex;
        align-items: center;
        gap: 0.25rem;
        font-size: 0.85rem;
    }
    .group-header wa-button, .derivation wa-button {
        --wa-form-control-padding-inline: 0.35em;
    }
    /* The header is padded like a derivation row, so its name and its buttons line up with theirs. */
    .group-header {
        padding: 0 0.25rem;
    }
    .group-header wa-input {
        flex: 1 1 auto;
    }
    /* The chain's name reads as its title, starting where a derivation's text does, underlined to show it edits. */
    .group-header wa-input::part(base) {
        padding-inline-start: 0;
        border-width: 0 0 1px 0;
        border-radius: 0;
        background-color: transparent;
    }
    /* Placed where a derivation's text would start. */
    .group .empty {
        margin: 0.375rem 0.25rem 0.125rem 0.25rem;
        font-size: 0.8rem;
    }
    .group-header .name {
        flex: 1 1 auto;
    }
    .side {
        margin-left: 0.5rem;
        font-size: 0.8rem;
    }
    .derivation {
        padding: 0.125rem 0.25rem;
        border-radius: 0.25rem;
        cursor: pointer;
    }
    .derivation.selected {
        background: var(--wa-color-brand-fill-quiet);
    }
    .derivation .label {
        flex: 0 0 5rem;
    }
    /* A derivation's reference reads as text in the row; the border shows only to point the control out. */
    .derivation wa-select::part(combobox) {
        border-color: transparent;
        background-color: transparent;
    }
    .derivation wa-select:hover::part(combobox), .derivation wa-select:focus-within::part(combobox) {
        border-color: var(--wa-color-surface-border);
    }
    .derivation wa-select {
        flex: 1 1 auto;
        min-width: 0;
    }
.confirm {
    position: absolute;
    inset: auto 0 0 0;
    z-index: 1;
    padding: 0.75rem;
    border: 1px solid var(--wa-color-warning-fill-loud);
    border-radius: 0.25rem;
    background: var(--wa-color-surface-raised);
}
    .confirm p {
        margin: 0 0 0.5rem;
    }
footer {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}
    .problems {
        margin: 0;
        padding-left: 1.25rem;
        color: var(--wa-color-warning-fill-loud);
        font-size: 0.85rem;
    }
    /* Web Awesome pads a switch's top to space it from a control above, which centring would set below the row. */
    .footer-row wa-switch {
        padding-top: 0;
    }
    .spacer {
        flex: 1 1 auto;
    }
    .save-label {
        display: inline-grid;
        place-items: center;
    }
        .save-label > * {
            grid-area: 1 / 1;
        }
        .save-label .hidden {
            visibility: hidden;
        }
    .storage, .message {
        font-size: 0.85rem;
    }
    .message {
        margin: 0;
    }
</style>
