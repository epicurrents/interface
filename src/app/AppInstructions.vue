<template>
    <wa-dialog class="epicv-dialog"
        :label="$t('Instructions')"
        :style="`--width:60rem;`"
    >
        <wa-tab-group @wa-after-hide.stop="">
            <wa-tab v-for="tab of tabs" :key="`instructions-tab-${tab.name}`"
                :panel="tab.name"
                slot="nav"
            >
                {{ $t(tab.label) }}
            </wa-tab>
            <wa-tab-panel v-for="tab of tabs" :key="`instructions-panel-${tab.name}`"
                :name="tab.name"
            >
                <wa-scroller orientation="vertical">
                    <wa-callout v-if="tab.description">
                        <p>{{ $t(tab.description) }}</p>
                    </wa-callout>
                    <instructions-content :hotkeys="tab.hotkeys" :sections="tab.content"></instructions-content>
                </wa-scroller>
            </wa-tab-panel>
        </wa-tab-group>
    </wa-dialog>
</template>

<script lang="ts">
/**
 * This component provides instructions on how to use the application: a general tab, and one for each active module
 * that has instructions of its own.
 */
import { defineComponent } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import { useContext } from "#config"
import InstructionsContent from "#app/InstructionsContent.vue"
import { instructions } from "#app/instructions"
import type { InstructionsSection, InterfaceModuleSchema } from "#types/config"

type InstructionsTab = {
    content: InstructionsSection[]
    description: string
    hotkeys?: InstanceType<typeof InstructionsContent>['$props']['hotkeys']
    label: string
    name: string
}

export default defineComponent({
    name: 'AppInstructions',
    components: {
        InstructionsContent,
    },
    setup () {
        const store = useStore()
        const tabs = [{
            content: instructions,
            description: 'How to use the application in general. Each type of study has its own instructions on its tab.',
            label: 'General',
            name: 'general',
        }] as InstructionsTab[]
        for (const mod of store.state.INTERFACE.modules.keys()) {
            const { SCHEMAS, SETTINGS } = useContext(store, mod)
            const schema = SCHEMAS as Partial<InterfaceModuleSchema> | undefined
            if (!schema?.module || !schema.instructions?.content.length) {
                continue
            }
            tabs.push({
                content: schema.instructions.content,
                description: schema.instructions.description,
                hotkeys: SETTINGS.hotkeys as InstructionsTab['hotkeys'],
                label: schema.instructions.label.short,
                name: schema.module,
            })
        }
        return {
            tabs,
        }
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
    },
    beforeMount () {
        // Add component styles to shadow root
        this.$store.dispatch(
            'add-component-styles',
            { component: this.$options.name, styles: this.$options.__scopeId }
        )
    },
})
</script>

<style scoped>
/* Held to the top rather than centred, so the dialog does not move when a tab of another height is chosen. */
.epicv-dialog::part(dialog) {
    margin-block: 5vh auto;
    max-height: 90vh;
}
.epicv-dialog::part(body) {
    padding-right: 0.5rem;
}
/*
 * The open tab's scroller is sized by the application's dialog rules (App.vue), which need every layer between the
 * dialog body and the scroller to be a flex item allowed to shrink: here the tab group and the active panel.
 */
.epicv-dialog wa-tab-group,
.epicv-dialog wa-tab-group::part(base),
.epicv-dialog wa-tab-group::part(body),
.epicv-dialog wa-tab-panel[active],
.epicv-dialog wa-tab-panel::part(base) {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
}
.epicv-dialog wa-tab-panel::part(base) {
    padding: 1rem 0 0.5rem 0;
}
.epicv-dialog wa-callout {
    margin-bottom: 1rem;
}
.epicv-dialog wa-callout p {
    margin: 0;
}
</style>
