<template>
    <div data-component="radiology-pane">
        <div class="header">
            <span class="title">{{ resource.name }}</span>
            <wa-button
                appearance="plain"
                class="open-in-view"
                size="small"
                :title="$t('Open in the radiology view')"
                @click="openInView"
            >
                <app-icon name="arrows-maximize"></app-icon>
            </wa-button>
            <wa-button
                appearance="plain"
                class="close"
                size="small"
                :title="$t('Close')"
                @click="close"
            >
                <app-icon name="xmark"></app-icon>
            </wa-button>
        </div>
        <radiology-frame v-if="viewerUrl && holdsFrame"
            :backLabel="$t('Close')"
            class="frame"
            ref="frame"
            :studyId="resource.id"
            :title="resource.name"
            :viewerUrl="viewerUrl"
            @back="close"
            @message="handleMessage"
        ></radiology-frame>
        <div v-else-if="!viewerUrl" class="notice" role="alert">
            {{ $t('The viewer page of this study may not be shown.') }}
        </div>
        <div v-else class="notice">
            {{ $t('The study is open in the radiology view.') }}
        </div>
    </div>
</template>

<script lang="ts">
/**
 * Shows a radiology study in a side pane, beside the recording it is attached to.
 *
 * The pane frames the study's viewer page through `RadiologyFrame`, at the address the radiology module allows
 * (`viewerUrl.ts`), and holds the one radiology frame while its host view is shown (`frameClaim.ts`): the radiology
 * view takes the frame when the study is opened there, and the pane takes it back, framing the page anew, when its view
 * is shown again. The pane knows nothing of the view it is in; the host passes `shown` and decides its size and theme.
 *
 * The framed page's request to go back (`epicurrents:radiology:return`) closes the pane, honoured from the pane's own
 * frame and the origin of the page it was pointed at only.
 */
import { defineComponent, PropType, ref, Ref } from "vue"
import { useStore } from "vuex"
import { T } from "#i18n"
import type { DataResource } from "@epicurrents/core/types"
import RadiologyFrame from "./RadiologyFrame.vue"
import { claimFrame, holdsFrame, releaseFrame } from "../frameClaim"
import type RadiologyResource from "../RadiologyResource"
import { RADIOLOGY_RETURN_MESSAGE } from "../RadiologyResource"
import { resolveViewerUrl } from "../viewerUrl"
import { parentOf } from "../wayBack"

export default defineComponent({
    name: "RadiologyPane",
    components: {
        RadiologyFrame,
    },
    props: {
        /** The radiology study to show. */
        resource: {
            type: Object as PropType<DataResource>,
            required: true,
        },
        /** Whether the view the pane is in is the one shown, so the pane may hold the frame. */
        shown: {
            type: Boolean,
            default: true,
        },
    },
    setup () {
        const ID = 'RadiologyPane-' + useStore().state.APP.runningId++
        const frame = ref<InstanceType<typeof RadiologyFrame>>() as Ref<InstanceType<typeof RadiologyFrame> | undefined>
        return {
            ID,
            frame,
        }
    },
    computed: {
        /** Whether the pane frames the page, rather than the radiology view. */
        holdsFrame (): boolean {
            return holdsFrame(this.ID)
        },
        /** The resolved, allowed address of the study's viewer page, or empty when it may not be framed. */
        viewerUrl (): string {
            return resolveViewerUrl((this.resource as RadiologyResource).viewerUrl)?.href ?? ''
        },
    },
    watch: {
        shown (value: boolean) {
            if (value) {
                claimFrame(this.ID)
            }
        },
    },
    methods: {
        /**
         * Override the default I18n translate method.
         * Returns a component-specific translation (default) or a
         * general translation (fallback) for the given key string.
         */
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        /** Close the pane. */
        close () {
            this.$store.dispatch('set-side-pane', null)
        },
        /**
         * Close the pane when its page asks to go back.
         * @param event - A message the frame's page posted to the application window.
         */
        handleMessage (event: MessageEvent) {
            if ((event.data as { type?: string } | null)?.type !== RADIOLOGY_RETURN_MESSAGE) {
                return
            }
            if (!this.viewerUrl || event.origin !== new URL(this.viewerUrl).origin) {
                return
            }
            this.close()
        },
        /** Open the study in the radiology view, which takes the frame. */
        openInView () {
            const parent = parentOf(this.$store.state, this.resource as RadiologyResource)
            if (parent) {
                this.$store.dispatch('set-active-child-resource', { child: this.resource, parent })
            }
        },
    },
    beforeMount () {
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        if (this.shown) {
            claimFrame(this.ID)
        }
    },
    beforeUnmount () {
        releaseFrame(this.ID)
    },
})
</script>

<style scoped>
[data-component="radiology-pane"] {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    color: var(--epicv-text-main);
    background-color: var(--epicv-background);
}
.header {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    gap: 0.25rem;
    height: 2rem;
    padding: 0 0.25rem 0 0.5rem;
    border-bottom: 1px solid var(--epicv-border);
    font-size: 0.8rem;
}
    .header .title {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
.frame {
    flex: 1;
    min-height: 0;
}
.notice {
    padding: 2rem;
    text-align: center;
    color: var(--epicv-text-faint);
}
</style>
