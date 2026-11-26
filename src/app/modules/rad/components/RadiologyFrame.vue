<template>
    <div data-component="radiology-frame">
        <iframe v-if="viewerUrl && !failed" :key="frameKey"
            allow="fullscreen"
            ref="frame"
            referrerpolicy="no-referrer"
            :src="viewerUrl"
            :title="title"
            @load="frameLoaded"
        ></iframe>
        <div v-if="viewerUrl && loading" class="loading">
            <wa-spinner class="inline"></wa-spinner>
            {{ $t('Loading the viewer') }}
        </div>
        <div v-else-if="failed" class="error" role="alert">
            <div class="message">
                <app-icon class="inline" name="triangle-exclamation"></app-icon>
                {{ $t('The viewer page could not be shown.') }}
            </div>
            <div class="actions">
                <wa-button appearance="plain" variant="brand" @click="retry">
                    {{ $t('Try again') }}
                </wa-button>
                <wa-button appearance="plain" @click="goBack">
                    {{ backLabel || $t('Back') }}
                </wa-button>
            </div>
        </div>
    </div>
</template>

<script lang="ts">
/**
 * Frames a radiology viewer page.
 *
 * The page is framed only at an address the host has already resolved and allowed (`viewerUrl.ts`); this component
 * checks nothing about the address itself. The frame carries no `sandbox` attribute, since the page is application code
 * of an allowed origin that needs scripts and its own origin, which a sandbox granting both does not restrict.
 *
 * Another study, another address or a retry gets a frame of its own, so a frame's history never holds another study's
 * page. A loading state covers the frame until its page has loaded. A page of the application's own origin that then
 * turns out to be blank or unreadable is replaced by a message with a retry, which frames the page anew, and the way
 * back, which the host decides (`back`).
 *
 * Messages posted by this frame's page to the window holding the frame are passed on as `message`, and no others, so a
 * host never has to tell its own frame's messages from another's. What a message may ask is the host's decision. The
 * window holding the frame is the application window, or the Picture-in-Picture window the frame has been moved into;
 * a frame moved between documents loads its page anew, and is listened to in its new window from that load on.
 */
import { defineComponent, PropType, ref, Ref } from "vue"
import { T } from "#i18n"

export default defineComponent({
    name: "RadiologyFrame",
    props: {
        /** Label of the way back offered when the page could not be shown; `Back` when not given. */
        backLabel: {
            type: String,
            default: '',
        },
        /** Id of the study shown, so another study gets a frame of its own. */
        studyId: {
            type: String,
            default: '',
        },
        /** Accessible title of the frame. */
        title: {
            type: String,
            default: '',
        },
        /** The resolved, allowed address to frame; empty for none. */
        viewerUrl: {
            type: String as PropType<string>,
            default: '',
        },
    },
    emits: ['back', 'message'],
    setup (props) {
        /** How many times the page has been framed anew after a failure. */
        const attempt = ref(0)
        /** Whether the framed page loaded blank or unreadable. */
        const failed = ref(false)
        const frame = ref<HTMLIFrameElement>() as Ref<HTMLIFrameElement | undefined>
        /** Whether the frame is still loading its page. */
        const loading = ref(!!props.viewerUrl)
        return {
            attempt,
            failed,
            frame,
            /** The windows listened to for the page's messages: the application window and any the frame moved into. */
            listenedWindows: new Set<Window>(),
            loading,
        }
    },
    computed: {
        /** Identifies the frame, so another study, another address or a retry gets a frame of its own. */
        frameKey (): string {
            return `${this.studyId}|${this.viewerUrl}|${this.attempt}`
        },
        /** Identifies the page shown, apart from retries. */
        pageKey (): string {
            return `${this.studyId}|${this.viewerUrl}`
        },
    },
    watch: {
        pageKey () {
            this.attempt = 0
            this.failed = false
            this.loading = !!this.viewerUrl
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
         * End the loading state once the frame has loaded a page, and check a page of the application's own origin:
         * one that is blank, or cannot be read because the frame ended up somewhere else, was not shown.
         * @param event - The load event of a frame.
         */
        frameLoaded (event: Event) {
            const frame = event.target as HTMLIFrameElement
            if (this.frame && frame !== this.frame) {
                // A frame that has been replaced.
                return
            }
            this.loading = false
            const holder = frame.ownerDocument?.defaultView
            if (holder) {
                this.listenTo(holder)
            }
            if (!this.viewerUrl || new URL(this.viewerUrl).origin !== window.location.origin) {
                return
            }
            let address = ''
            try {
                address = frame.contentWindow?.location.href ?? ''
            } catch {
                // The frame holds a page of another origin, such as the browser's own error page.
            }
            if (!address || address === 'about:blank') {
                this.failed = true
            }
        },
        /** The window of the frame's page, or null while there is no frame. */
        frameWindow (): Window | null {
            return this.frame?.contentWindow ?? null
        },
        /** Ask the host for the way back from a page that could not be shown. */
        goBack () {
            this.$emit('back')
        },
        /**
         * Pass on a message posted by this frame's page.
         * @param event - A message posted to the application window.
         */
        handleMessage (event: MessageEvent) {
            const source = this.frameWindow()
            if (source && event.source === source) {
                this.$emit('message', event)
            }
        },
        /**
         * Listen to `target` for the messages of the frame's page, once.
         * @param target - A window that holds, or has held, the frame.
         */
        listenTo (target: Window) {
            if (!this.listenedWindows.has(target)) {
                this.listenedWindows.add(target)
                target.addEventListener('message', this.handleMessage)
            }
        },
        /** Frame the page anew. */
        retry () {
            this.attempt++
            this.failed = false
            this.loading = true
        },
    },
    beforeMount () {
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
    mounted () {
        this.listenTo(window)
    },
    beforeUnmount () {
        for (const target of this.listenedWindows) {
            target.removeEventListener('message', this.handleMessage)
        }
        this.listenedWindows.clear()
    },
})
</script>

<style scoped>
[data-component="radiology-frame"] {
    position: relative;
    width: 100%;
    height: 100%;
    /* Under the frame while its page loads, so a study opens on the host's background rather than a blank one. */
    background-color: var(--epicv-background);
}
    [data-component="radiology-frame"] iframe {
        display: block;
        width: 100%;
        height: 100%;
        border: none;
    }
/* Over the frame until its page has loaded. */
.loading {
    position: absolute;
    inset: 0;
    padding: 2rem;
    text-align: center;
    color: var(--epicv-text-faint);
    background-color: var(--epicv-background);
}
.error {
    padding: 2rem;
    text-align: center;
    color: var(--epicv-text-faint);
}
    .error .actions {
        display: flex;
        justify-content: center;
        gap: 0.5rem;
        margin-top: 1rem;
    }
</style>
