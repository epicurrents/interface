<template>
    <section v-for="(section, idx) of sections" :key="`instructions-section-${idx}`">
        <h3>{{ $t(section.title) }}</h3>
        <p v-for="(text, idy) of section.paragraphs || []" :key="`instructions-text-${idx}-${idy}`">{{ $t(text) }}</p>
        <dl v-if="section.items?.length">
            <div v-for="(item, idy) of visibleItems(section)" :key="`instructions-item-${idx}-${idy}`" class="item">
                <dt>
                    <app-icon v-if="item.icon" :name="item.icon"></app-icon>
                    <span v-if="item.term">{{ $t(item.term) }}</span>
                    <span v-for="combination of itemKeys(item)" :key="combination" class="keys">
                        <kbd v-for="key of combination.split('+')" :key="key">{{ key }}</kbd>
                    </span>
                </dt>
                <dd>{{ $t(item.text) }}</dd>
            </div>
        </dl>
    </section>
</template>

<script lang="ts">
/**
 * The sections of one tab of the instructions dialog.
 */
import { defineComponent, type PropType } from "vue"
import { T } from "#i18n"
import type { InstructionsItem, InstructionsSection } from "#types/config"

/** What the instructions need to know of a hotkey setting. */
type Hotkey = { control?: boolean, key: string, shift?: boolean } | null

export default defineComponent({
    name: 'InstructionsContent',
    props: {
        /** Hotkey settings the items' `hotkey` names are looked up in. */
        hotkeys: {
            type: Object as PropType<Record<string, Hotkey>>,
            default: () => ({}),
        },
        sections: {
            type: Array as PropType<InstructionsSection[]>,
            required: true,
        },
    },
    methods: {
        /**
         * Override the default I18n translate method. The dialog's name is the scope, so that one locale file holds
         * every text of the dialog.
         */
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, 'AppInstructions', params, capitalized)
        },
        /** The key combinations shown for an item, its hotkey first. */
        itemKeys (item: InstructionsItem): string[] {
            const hotkey = item.hotkey ? this.hotkeys[item.hotkey] : null
            if (!hotkey) {
                return item.keys || []
            }
            const combination = [
                hotkey.control ? 'Ctrl' : '',
                hotkey.shift ? 'Shift' : '',
                hotkey.key.toUpperCase(),
            ].filter(Boolean).join('+')
            return [combination, ...(item.keys || [])]
        },
        /**
         * The items of a section to list. An item known only by a hotkey the settings do not have is left out, since
         * nothing would tell what it describes.
         */
        visibleItems (section: InstructionsSection): InstructionsItem[] {
            return (section.items || []).filter(item => item.icon || item.term || this.itemKeys(item).length)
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
section:not(:first-child) {
    margin-top: 1.5rem;
}
h3 {
    margin: 0 0 0.5rem 0;
    color: var(--epicv-text-emphasis);
    font-size: 1.1rem;
}
p {
    max-width: 48rem;
    margin: 0 0 0.5rem 0;
    line-height: 1.4;
}
dl {
    margin: 0;
}
.item {
    display: grid;
    grid-template-columns: minmax(10rem, 1fr) 3fr;
    gap: 1rem;
    padding: 0.4rem 0;
    border-top: 1px solid var(--epicv-border-faint);
}
dt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: flex-start;
    gap: 0.25rem 0.5rem;
    font-weight: 600;
    line-height: 1.4;
}
dd {
    margin: 0;
    line-height: 1.4;
}
.keys {
    display: inline-flex;
    gap: 0.15rem;
}
kbd {
    min-width: 1.5em;
    padding: 0.1em 0.4em;
    border: 1px solid var(--epicv-border);
    border-radius: 0.25rem;
    font-family: inherit;
    font-size: 0.85em;
    font-weight: 400;
    text-align: center;
    white-space: nowrap;
}
</style>
