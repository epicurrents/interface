<template>
    <div data-component="spectrogram-settings" class="settings">
        <label class="field">
            <span class="label with-info" id="epicv-spectrogram-epoch-label">
                {{ $t('Epoch') }}
            </span>
            <wa-tooltip for="epicv-spectrogram-epoch-label">
                {{ $t('The trend is computed in epochs.') }}<br />
                {{ $t('The epoch length is the duration of each epoch and controls the minimum frequency the trend can display.') }}<br />
                {{ $t('The epoch step is the time between the start of consecutive epochs and controls the temporal resolution of the trend.') }}
            </wa-tooltip>
            <wa-input
                class="epoch-length"
                id="epicv-spectrogram-epoch-length"
                :min="0"
                :placeholder="String(derivedEpochLength)"
                :step="1"
                size="s"
                type="number"
                :value="localEpochLength ? String(localEpochLength) : ''"
                @change="onEpochLengthChanged($event)"
            >
            </wa-input>
            /
            <epoch-step-field :epoch-length="effectiveEpochLength" trend="spectrogram"></epoch-step-field>
            <wa-tooltip for="epicv-spectrogram-epoch-length">{{ $t('Epoch length (s)') }}</wa-tooltip>
        </label>
        <label class="field toggle">
            <span class="label">{{ $t('Mode') }}</span>
            <div class="options">
                <a
                    :class="{ active: localMode === 'proportion' }"
                    @click="setMode('proportion')"
                >
                    {{ $t('Proportion') }}
                </a>
                /
                <a
                    :class="{ active: localMode === 'power' }"
                    @click="setMode('power')"
                >
                    {{ $t('Power') }}
                </a>
            </div>
        </label>
        <label class="field toggle">
            <span class="label with-info" id="epicv-spectrogram-scale-label">{{ $t('Scale') }}</span>
            <wa-tooltip for="epicv-spectrogram-scale-label">
                {{ $t('EEG power falls with frequency, so each epoch is scaled before it is drawn.') }}<br />
                {{ $t('Frequency weights each bin by its frequency.') }}<br />
                {{ $t('Background draws each bin relative to the falling background fitted to its epoch, so a rhythm shows by how far it stands out.') }}
            </wa-tooltip>
            <div class="options">
                <a
                    :class="{ active: !localRelativeToBackground }"
                    @click="setRelativeToBackground(false)"
                >
                    {{ $t('Frequency') }}
                </a>
                /
                <a
                    :class="{ active: localRelativeToBackground }"
                    @click="setRelativeToBackground(true)"
                >
                    {{ $t('Background') }}
                </a>
            </div>
        </label>
        <label class="field toggle">
            <span class="label">{{ $t('Ref') }}</span>
            <div class="options">
                <a
                    :class="{ active: !localAverageReference }"
                    @click="setAverageReference(false)"
                >
                    {{ $t('Derivation') }}
                </a>
                /
                <a
                    :class="{ active: localAverageReference }"
                    @click="setAverageReference(true)"
                >
                    {{ $t('Average') }}
                </a>
            </div>
        </label>
        <p class="hint">
            <a @click="$emit('recompute')">{{ $t('Recompute') }}</a>
            {{ $t('after changes.') }}
        </p>
    </div>
</template>

<script lang="ts">
/**
 * Settings panel for the spectrogram trend.
 * Epoch length changes require a manual recompute to take effect.
 */
import { resolveTrendEpochLength } from '@epicurrents/core/util'
import { defineComponent, ref } from 'vue'
import { T } from '#i18n'
import { useStore } from 'vuex'
import { useEegContext } from '../..'
import EpochStepField from '../EpochStepField.vue'

const SCOPE = 'SpectrogramSettings'

export default defineComponent({
    name: 'SpectrogramSettings',
    components: {
        EpochStepField,
    },
    setup () {
        const localAverageReference = ref(false)
        const localEpochLength = ref(0)
        const localMode = ref<'power' | 'proportion'>('proportion')
        const localRelativeToBackground = ref(false)
        return {
            localAverageReference,
            localEpochLength,
            localMode,
            localRelativeToBackground,
            ...useEegContext(useStore(), SCOPE),
        }
    },
    computed: {
        /** The epoch length the step applies to: the pinned one, or the derived one while unpinned. */
        effectiveEpochLength (): number {
            return this.localEpochLength || this.derivedEpochLength
        },
        /** The length the trend actually computes at, shown as the placeholder while unpinned. */
        derivedEpochLength (): number {
            return resolveTrendEpochLength(this.RESOURCE?.totalDuration ?? 0, this.SETTINGS.trends?.spectrogram)
        },
    },
    methods: {
        $t (key: string) {
            return T(key, SCOPE)
        },
        onEpochLengthChanged (event: Event) {
            // An emptied field asks for the length to scale with the recording again, which is what
            // a zero says in the settings; anything else is a length the user is pinning.
            const input = (event.target as HTMLInputElement).value.trim()
            const raw = input ? Number(input) : 0
            if (!Number.isFinite(raw) || raw < 0) {
                return
            }
            this.localEpochLength = raw
            this.$store.dispatch('set-settings-value', {
                field: 'eeg.trends.spectrogram.epochLength',
                value: raw,
            })
        },
        setAverageReference (value: boolean) {
            this.localAverageReference = value
            this.$store.dispatch('set-settings-value', {
                field: 'eeg.trends.spectrogram.averageReference',
                value,
            })
        },
        setMode (m: 'power' | 'proportion') {
            this.localMode = m
            this.$store.dispatch('set-settings-value', {
                field: 'eeg.trends.spectrogram.mode',
                value: m,
            })
        },
        setRelativeToBackground (value: boolean) {
            this.localRelativeToBackground = value
            this.$store.dispatch('set-settings-value', {
                field: 'eeg.trends.spectrogram.relativeToBackground',
                value,
            })
        },
    },
    beforeMount () {
        // Initialise local state from persisted settings so the buttons reflect
        // any value that was saved from a previous session.
        const s = (this.SETTINGS as Record<string, unknown> & {
            trends?: { spectrogram?: {
                averageReference?: boolean, epochLength?: number, mode?: string, relativeToBackground?: boolean
            } }
        }).trends?.spectrogram
        this.localAverageReference     = s?.averageReference     ?? false
        this.localEpochLength          = s?.epochLength          ?? 0
        this.localMode                 = (s?.mode as 'power' | 'proportion') ?? 'proportion'
        this.localRelativeToBackground = s?.relativeToBackground ?? false
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
})
</script>

<style scoped>
[data-component="spectrogram-settings"] {
    box-sizing: border-box;
    padding: 0.25rem 0.5rem;
}
    .field {
        align-items: center;
        display: flex;
        flex: 1;
        gap: 0.5rem;
        justify-content: space-between;
        width: 100%;
    }
        .field > .label {
            flex: 1 1 auto;
        }
        .field > wa-input {
            flex: 0 0 3.75rem;
            height: 2rem;
            max-width: 3.75rem;
        }
        .field.toggle {
            padding-top: 0.5rem;
        }
    .options {
        display: flex;
        gap: 0.25rem;
    }
        .options a {
            cursor: pointer;
        }
        .options a.active {
            font-weight: bold;
        }
</style>
