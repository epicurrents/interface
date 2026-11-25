<template>
    <div data-component="radiology-interface"
        :id="`epicurrents-radiology-interface-${$store.state.APP.id}`"
    >
        <radiology-frame v-if="viewerUrl && holdsFrame"
            class="viewer"
            ref="frame"
            :studyId="studyId"
            :title="viewerTitle"
            :viewerUrl="viewerUrl"
            @back="goBack"
            @message="handleMessage"
        ></radiology-frame>
        <div v-else class="viewer empty">
            <template v-if="!viewerUrl">{{ $t('No radiology study is open.') }}</template>
        </div>
        <component v-if="$store.state.APP.uiComponentVisible.footer && !$store.state.INTERFACE.app.isExpanded"
            class="footer"
            :is="footer"
        ></component>
    </div>
</template>

<script lang="ts">
/**
 * Frames the viewer page of the active radiology resource.
 *
 * The application keeps this view mounted and hidden while another view is active, so the study it shows is kept
 * across a switch to another view and back. The frame itself is held only while no other host has claimed it
 * (`frameClaim.ts`): a side pane showing a study beside a recording takes it while the view is hidden, and the view
 * claims it back, framing the page anew, when it is shown again. The study is dropped, and the view left empty, once
 * the active dataset no longer holds it: when another dataset becomes active, or the study is removed or destroyed.
 *
 * Only an address the radiology module allows is framed: an `http:` or `https:` page of the application's own origin
 * or of an origin the host named (`viewerUrl.ts`). Framing, loading and the page that could not be shown are
 * `RadiologyFrame`'s; the way back it offers from such a page is the nearest step back from the study.
 *
 * The framed page may ask to go back by posting `{ type: 'epicurrents:radiology:return' }` to this window. The request
 * is honoured only from the frame's own window and the origin of the page it was pointed at, while this view is the
 * one shown and the study is still the one open, and takes the nearest step back from the study: to the resource it
 * is attached to, or to the dataset when it has none.
 */
import { defineComponent, markRaw, ref, Ref } from "vue"
import { T } from "#i18n"
import { Log } from "scoped-event-log"
import { useStore } from "vuex"
import RadiologyFrame from "#app/modules/rad/components/RadiologyFrame.vue"
import { claimFrame, holdsFrame, releaseFrame } from "#app/modules/rad/frameClaim"
import type RadiologyResource from "#app/modules/rad/RadiologyResource"
import { RADIOLOGY_MODALITY } from "#app/modules/rad/RadiologyResource"
import { resolveViewerUrl } from "#app/modules/rad/viewerUrl"
import { activeStudy, datasetHolds, isReturnRequest, RADIOLOGY_VIEW, stepBack } from "#app/modules/rad/wayBack"

export default defineComponent({
    name: "RadiologyInterface",
    components: {
        RadiologyFrame,
    },
    setup () {
        const ID = 'RadiologyInterface-' + useStore().state.APP.runningId++
        const frame = ref<InstanceType<typeof RadiologyFrame>>() as Ref<InstanceType<typeof RadiologyFrame> | undefined>
        /** The study the frame shows, which the way back leaves. */
        const study = null as RadiologyResource | null
        /** Id of the study the frame shows. */
        const studyId = ref('')
        // Unsubscribe from store mutations.
        const unsubscribe = null as null | (() => void)
        const viewerTitle = ref('')
        /** The resolved, allowed address the frame is pointed at. */
        const viewerUrl = ref('')
        return {
            ID,
            frame,
            study,
            studyId,
            unsubscribe,
            viewerTitle,
            viewerUrl,
        }
    },
    computed: {
        footer () {
            return markRaw(this.$store.getters.getResourceFooter(RADIOLOGY_MODALITY))
        },
        /** Whether this view frames the page, rather than a side pane that has claimed the frame. */
        holdsFrame (): boolean {
            return holdsFrame(this.ID)
        },
        viewName (): string {
            return this.$store.state.APP.view?.name ?? ''
        },
    },
    watch: {
        viewName (value: string) {
            // The study may have left the dataset, and another host may have claimed the frame, while the view was
            // hidden.
            if (value === RADIOLOGY_VIEW) {
                this.checkActiveResource()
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
        /**
         * Frame the active radiology resource's page. With no radiology resource active the study is kept as it is
         * while the active dataset still holds it, since this view is hidden then and the study is kept for the user's
         * return; a study the dataset no longer holds is dropped. The frame is claimed while this view is shown.
         */
        checkActiveResource () {
            const state = this.$store.state
            const study = activeStudy(state)
            if (!study) {
                if (this.viewerUrl && !datasetHolds(state, this.study)) {
                    this.clearStudy()
                }
                return
            }
            const page = resolveViewerUrl(study.viewerUrl)
            if (!page) {
                Log.error(`The viewer address of study '${study.name}' may not be framed.`, this.$options.name || '')
                this.clearStudy()
                return
            }
            if (this.viewName === RADIOLOGY_VIEW) {
                claimFrame(this.ID)
            }
            this.study = study
            this.studyId = study.id
            this.viewerTitle = study.name
            this.viewerUrl = page.href
        },
        /** Drop the study and its frame, leaving the view empty. */
        clearStudy () {
            this.study = null
            this.studyId = ''
            this.viewerTitle = ''
            this.viewerUrl = ''
            releaseFrame(this.ID)
        },
        /** Take the way back from the study whose page could not be shown. */
        goBack () {
            const study = this.study
            this.clearStudy()
            stepBack(this.$store, study)
        },
        /**
         * Answer the framed page's request to go back.
         * @param event - A message the frame's page posted to this window.
         */
        handleMessage (event: MessageEvent) {
            if (!isReturnRequest(event, this.frame?.frameWindow(), this.$store.state, this.study)) {
                return
            }
            stepBack(this.$store, this.study)
        },
    },
    beforeMount () {
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        this.unsubscribe = this.$store.subscribe(mutation => {
            if (mutation.type === 'set-active-resource' || mutation.type === 'set-active-dataset') {
                this.$nextTick(() => {
                    this.checkActiveResource()
                })
            }
        })
        // Core changes the dataset and its resources without a store mutation as well.
        this.$store.state.addEventListener(['remove-resource', 'set-active-dataset', 'set-active-resource'], () => {
            this.checkActiveResource()
        }, this.ID)
        this.$store.dispatch('display-viewer')
        this.checkActiveResource()
    },
    beforeUnmount () {
        releaseFrame(this.ID)
        this.$store.state.removeAllEventListeners(this.ID)
        if (this.unsubscribe) {
            this.unsubscribe()
        }
    },
})
</script>

<style scoped>
[data-component="radiology-interface"] {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
}
.viewer {
    flex: 1;
    min-height: 0;
}
.empty {
    padding: 2rem;
    text-align: center;
    color: var(--epicv-text-faint);
    background-color: var(--epicv-background);
}
.footer {
    position: relative;
    flex-basis: calc(1.5rem + 1px);
}
</style>
