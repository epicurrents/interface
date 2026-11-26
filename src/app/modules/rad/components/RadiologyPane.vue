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
 *
 * While the pointer is over an annotation event of the recording the study is attached to, the pane posts the event's
 * electrode names into the frame (`epicurrents:radiology:highlight`), and takes the highlight back when the pointer
 * leaves (`epicurrents:radiology:clear`). Otherwise it posts the electrodes of the events the recording's view
 * announces under its main cursor (`cursor-events-changed`), so dragging the cursor shows which contacts those events
 * involve at each moment; a hovered label takes their place until the pointer leaves it. Every message goes to the
 * origin of the page the frame was pointed at only, so a page that has navigated elsewhere receives nothing.
 */
import { defineComponent, PropType, ref, Ref } from "vue"
import { useStore } from "vuex"
import { EventScopes } from "@epicurrents/core"
import { T } from "#i18n"
import { InterfaceEvents } from "#events/EventTypes"
import type { DataResource } from "@epicurrents/core/types"
import RadiologyFrame from "./RadiologyFrame.vue"
import { claimFrame, holdsFrame, releaseFrame } from "../frameClaim"
import type RadiologyResource from "../RadiologyResource"
import {
    RADIOLOGY_CLEAR_MESSAGE,
    RADIOLOGY_HIGHLIGHT_MESSAGE,
    RADIOLOGY_RETURN_MESSAGE,
} from "../RadiologyResource"
import { resolveViewerUrl } from "../viewerUrl"
import { parentOf } from "../wayBack"

/**
 * The names an interface event's `electrodes` holds, leaving out anything that is not one.
 * @param electrodes - The event detail's `electrodes`.
 */
function contactNames (electrodes: unknown): string[] {
    return Array.isArray(electrodes) ? electrodes.filter(name => typeof name === 'string' && name) : []
}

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
            /**
             * What the frame is asked to highlight: the contacts of the events under the recording's main cursor, and
             * whether the pointer is over an event's label, whose contacts take their place while it is.
             */
            highlight: { cursor: [] as string[], hovered: false },
            unsubscribers: [] as (() => void)[],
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
         * Highlight the contacts of an event of the recording the study is attached to, or take back the last highlight
         * for an event on no electrode.
         * @param event - The `annotation-hovered` interface event.
         */
        handleAnnotationHovered (event: Event) {
            const detail = (event as CustomEvent).detail as { electrodes?: string[], resourceId?: string } | undefined
            if (!this.isOwnRecording(detail?.resourceId)) {
                return
            }
            this.highlight.hovered = true
            this.postContacts(contactNames(detail?.electrodes))
        },
        /**
         * Return to the contacts of the events under the cursor, or take back the highlight, when the pointer leaves
         * an event of the recording the study is attached to.
         * @param event - The `annotation-unhovered` interface event.
         */
        handleAnnotationUnhovered (event: Event) {
            if (this.isOwnRecording((event as CustomEvent).detail?.resourceId)) {
                this.highlight.hovered = false
                this.postContacts(this.highlight.cursor)
            }
        },
        /**
         * Highlight the contacts of the events under the main cursor of the recording the study is attached to, unless
         * the pointer is over an event's label, whose contacts stay highlighted until it leaves.
         * @param event - The `cursor-events-changed` interface event.
         */
        handleCursorEventsChanged (event: Event) {
            const detail = (event as CustomEvent).detail as { electrodes?: string[], resourceId?: string } | undefined
            if (!this.isOwnRecording(detail?.resourceId)) {
                return
            }
            this.highlight.cursor = contactNames(detail?.electrodes)
            if (!this.highlight.hovered) {
                this.postContacts(this.highlight.cursor)
            }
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
        /**
         * Whether `resourceId` is the recording the study is attached to.
         * @param resourceId - ID of the resource an interface event concerns.
         */
        isOwnRecording (resourceId: unknown) {
            const parent = parentOf(this.$store.state, this.resource as RadiologyResource)
            return !!parent && parent.id === resourceId
        },
        /** Open the study in the radiology view, which takes the frame. */
        openInView () {
            const parent = parentOf(this.$store.state, this.resource as RadiologyResource)
            if (parent) {
                this.$store.dispatch('set-active-child-resource', { child: this.resource, parent })
            }
        },
        /**
         * Ask the frame to highlight `contacts`, or to take back its highlight when there are none.
         * @param contacts - Names of the contacts to highlight.
         */
        postContacts (contacts: string[]) {
            this.postToFrame(
                contacts.length
                    ? { type: RADIOLOGY_HIGHLIGHT_MESSAGE, contacts }
                    : { type: RADIOLOGY_CLEAR_MESSAGE }
            )
        },
        /**
         * Post a message into the frame, to the origin of the page it was pointed at. Nothing is posted while the pane
         * does not hold the frame.
         * @param message - The message to post.
         */
        postToFrame (message: { type: string, contacts?: string[] }) {
            const target = this.holdsFrame && this.viewerUrl ? this.frame?.frameWindow() : null
            if (target) {
                target.postMessage(message, new URL(this.viewerUrl).origin)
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
        const bus = window.__EPICURRENTS__?.EVENT_BUS
        if (bus) {
            this.unsubscribers.push(
                bus.addScopedEventListener(
                    InterfaceEvents.ANNOTATION_HOVERED,
                    this.handleAnnotationHovered,
                    this.ID,
                    EventScopes.INTERFACE,
                    'after',
                ),
                bus.addScopedEventListener(
                    InterfaceEvents.ANNOTATION_UNHOVERED,
                    this.handleAnnotationUnhovered,
                    this.ID,
                    EventScopes.INTERFACE,
                    'after',
                ),
                bus.addScopedEventListener(
                    InterfaceEvents.CURSOR_EVENTS_CHANGED,
                    this.handleCursorEventsChanged,
                    this.ID,
                    EventScopes.INTERFACE,
                    'after',
                ),
            )
        }
    },
    beforeUnmount () {
        for (const unsubscribe of this.unsubscribers.splice(0)) {
            unsubscribe()
        }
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
