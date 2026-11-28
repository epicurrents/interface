<template>
    <div data-component="menu-control"
        :class="[
            { 'disabled': !enabled },
            { 'join-left': joinLeft },
            { 'join-right': joinRight },
            { 'row-first': firstInRow },
        ]"
    >
        <wa-dropdown ref="control"
            class="control"
            hoist
            @wa-after-hide="releaseFocus"
            @wa-hide="setOpen"
            @wa-select="selectItem"
            @wa-show="setOpen"
        >
            <button ref="trigger"
                :class="['trigger', { open }]"
                :disabled="!enabled || undefined"
                slot="trigger"
                type="button"
            >
                <span class="label">{{ $t(label) }}</span>
                <span class="value">
                    <span v-if="prefix" class="prefix">{{ prefix }}</span>
                    {{ activeLabel || placeholder }}
                </span>
                <app-icon class="caret" name="angle-down"></app-icon>
            </button>
            <menu-item v-for="item in options" :key="`${ID}-option-${item.id}`"
                :item="item"
                :value="value"
            ></menu-item>
            <template v-for="(group, gIdx) in groups" :key="`${ID}-group-${gIdx}`">
                <wa-divider v-if="gIdx || options.length"></wa-divider>
                <h6 v-if="group.label.length">{{ group.label }}</h6>
                <menu-item v-for="item in group.items" :key="`${ID}-group-${gIdx}-item-${item.id}`"
                    :item="item"
                    :value="value"
                ></menu-item>
            </template>
        </wa-dropdown>
    </div>
</template>

<script lang="ts">
/**
 * A control showing a menu of items, some of which may open submenus. It shows the label of the item whose id is its
 * value, wherever in the menu the item is, and emits `selected` with an item that was chosen.
 */
import { defineComponent, h, PropType, Ref, ref, type FunctionalComponent } from "vue"
import { T } from "#i18n"
import { useStore } from "vuex"
import { DataResource } from "@epicurrents/core/types"
import { DropdownGroup, DropdownItem } from "#types/interface"
import { useActiveContext } from '#root/src/config'
import AppIcon from '#app/AppIcon.vue'

/**
 * One item of the menu, and its submenu if it has one. A render function, because a submenu's items have to be
 * children of the item element itself, in its `submenu` slot, which a recursive template cannot place.
 */
const MenuItem: FunctionalComponent<{ item: DropdownItem, value?: string | number | boolean }> = (props) => {
    const renderItem = (item: DropdownItem, slot?: string): ReturnType<typeof h> => {
        const children = [] as ReturnType<typeof h>[]
        if (item.icon) {
            children.push(h(AppIcon, { name: item.icon, slot: 'icon' }))
        }
        children.push(h('span', { class: 'label' }, item.label))
        if (item.suffix) {
            children.push(h('span', { class: 'suffix', slot: 'details' }, item.suffix))
        }
        for (const sub of item.items || []) {
            children.push(renderItem(sub, 'submenu'))
        }
        const selected = !item.items && props.value === item.id
        return h('wa-dropdown-item', {
            'data-selected': selected || undefined,
            disabled: item.enabled === false || undefined,
            slot,
            value: item.items ? undefined : item.id,
        }, children)
    }
    return renderItem(props.item)
}
MenuItem.props = ['item', 'value']

export default defineComponent({
    name: 'MenuControl',
    components: {
        MenuItem,
    },
    props: {
        id: {
            type: String,
            required: true,
        },
        enabled: {
            type: Boolean,
            default: true,
        },
        firstInRow: {
            type: Boolean,
            default: false,
        },
        groups: {
            type: Array as PropType<DropdownGroup[]>,
            default: [],
        },
        joinLeft: {
            type: Boolean,
            default: false,
        },
        joinRight: {
            type: Boolean,
            default: false,
        },
        label: {
            type: String,
            required: true,
        },
        options: {
            type: Array as PropType<DropdownItem[]>,
            default: [],
        },
        placeholder: {
            type: String,
            default: '',
        },
        prefix: {
            type: String,
            default: '',
        },
        reloadOn: {
            type: Array as PropType<string[]>,
            default: [],
        },
        value: {
            type: [String, Number, Boolean],
            default: '',
        },
    },
    emits: ['reload', 'selected'],
    setup () {
        const store = useStore()
        // Kept, since the active resource is gone by the time the control unmounts and its listeners are removed.
        const RESOURCE = ref(store.getters.getActiveResource() as DataResource | null)
        const control = ref<HTMLElement>() as Ref<HTMLElement>
        const open = ref(false)
        const trigger = ref<HTMLButtonElement>() as Ref<HTMLButtonElement>
        return {
            control,
            open,
            RESOURCE,
            trigger,
            ...useActiveContext(store, 'MenuControl'),
        }
    },
    computed: {
        /** Every item that can be chosen, submenus included, by id. */
        items (): Map<string, DropdownItem> {
            const items = new Map<string, DropdownItem>()
            const add = (item: DropdownItem) => {
                if (item.items) {
                    item.items.forEach(add)
                } else {
                    items.set(item.id, item)
                }
            }
            this.options.forEach(add)
            for (const group of this.groups) {
                group.items.forEach(add)
            }
            return items
        },
        activeLabel (): string {
            return this.items.get(String(this.value))?.label || ''
        },
    },
    methods: {
        $t: function (key: string, params = {}, capitalized = false) {
            return T(key, this.$options.name, params, capitalized)
        },
        /** Follow the `resource:` reload triggers on the active recording; see `DropdownControl`. */
        followResource () {
            this.RESOURCE?.removeAllEventListeners(this.ID)
            this.RESOURCE = this.$store.getters.getActiveResource() as DataResource | null
            if (!this.RESOURCE) {
                return
            }
            for (const reload of this.reloadOn) {
                const [scope, prop] = reload.split(':')
                if (scope === 'resource' && prop) {
                    this.RESOURCE.onPropertyChange(prop as keyof DataResource, this.reloadComponent, this.ID)
                }
            }
        },
        /**
         * Let go of the focus the menu returns to its trigger as it closes, so that the trigger loses its focus ring once
         * the menu is closed, as the selects do. A submenu closing reports the same event, so only the menu's own is
         * followed.
         * @param event - The after-hide event.
         */
        releaseFocus (event: Event) {
            if (event.target === this.control) {
                this.trigger?.blur()
            }
        },
        reloadComponent () {
            this.$nextTick(() => {
                this.$emit('reload')
            })
        },
        /**
         * Follow whether the menu is open, which turns the caret. A submenu showing or hiding reports the same events,
         * so only the menu's own are followed.
         * @param event - The show or hide event.
         */
        setOpen (event: Event) {
            if (event.target === this.control) {
                this.open = event.type === 'wa-show'
            }
        },
        selectItem (event: CustomEvent<{ item: HTMLElement & { value?: string } }>) {
            const item = this.items.get(event.detail.item.value || '')
            if (item && item.enabled !== false) {
                this.$emit('selected', item)
            }
        },
    },
    beforeMount () {
        this.$store.dispatch('add-component-styles', { component: this.$options.name, styles: this.$options.__scopeId })
    },
    mounted () {
        this.followResource()
        this.$store.state.addEventListener('set-active-resource', () => {
            this.$nextTick(() => {
                this.followResource()
                this.reloadComponent()
            })
        }, this.ID)
        for (const reload of this.reloadOn) {
            const [scope, prop] = reload.split(':')
            if ((scope === 'settings' || scope === 'property') && prop) {
                this.addPropertyChangeHandler(prop.replace(/\.$/, ''), this.reloadComponent)
            }
        }
    },
    beforeUnmount () {
        this.removePropertyChangeHandlers()
        this.RESOURCE?.removeAllEventListeners(this.ID)
        this.$store.state.removeAllEventListeners(this.ID)
    },
})
</script>

<style scoped>
[data-component="menu-control"] {
    display: flex;
    margin-left: 1rem;
    /** Leave one pixel to display the focus outline. */
    padding-right: 1px;
    border-left: 1px solid var(--epicv-border-faint);
    border-right: 1px solid var(--epicv-border-faint);
}
    [data-component="menu-control"].join-left {
        margin-left: 0;
        border-left: none;
    }
    [data-component="menu-control"].join-right {
        border-right: none;
    }
    [data-component="menu-control"].row-first {
        margin-left: 0;
    }
.control {
    flex: 1 1 100%;
    min-width: 0;
}
/* The trigger is drawn as the toolbar's selects are: a label above the value, no border and no hover highlight. */
.trigger {
    display: flex;
    align-items: center;
    position: relative;
    width: 100%;
    height: var(--epicv-controls-height);
    margin: 0;
    padding: 0 0 0 0.5rem;
    border: none;
    background: var(--wa-form-control-background-color);
    color: var(--wa-form-control-value-color);
    cursor: pointer;
    font: inherit;
    font-size: var(--wa-font-size-s);
    line-height: 1;
    text-align: left;
}
    /* Web Awesome's native button styles move a button as it is hovered and pressed, which the selects never do. */
    .trigger:hover,
    .trigger:active {
        background: var(--wa-form-control-background-color);
        color: var(--wa-form-control-value-color);
        transform: none;
    }
    /*
     * The selects show the focus ring outside their edge while open, whether a mouse or the keyboard opened them, and
     * so does the trigger.
     */
    .trigger:focus {
        outline: none;
    }
    .trigger:focus-visible,
    .trigger.open {
        outline: var(--wa-focus-ring);
        outline-offset: var(--wa-focus-ring-offset);
    }
    .trigger:disabled {
        cursor: default;
        opacity: 0.5;
    }
    .trigger .label {
        position: absolute;
        top: 3px;
        left: 0.5rem;
        color: var(--epicv-text-minor);
        font-size: 0.6rem;
        pointer-events: none;
    }
    .trigger .value {
        flex: 1 1 auto;
        min-width: 0;
        position: relative;
        top: 0.4rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .trigger .prefix {
        margin-inline-end: 0.25rem;
    }
    .trigger .caret {
        flex: 0 0 auto;
        margin: 0 0.25rem;
        font-size: 1.25rem;
        /* The selects turn their expand icon the same way. */
        transition: rotate var(--wa-transition-slow) var(--wa-transition-easing);
        rotate: 0deg;
    }
    .trigger.open .caret {
        rotate: -180deg;
    }
    .trigger:disabled .caret {
        display: none;
    }
h6 {
    margin: 0.25rem 0.75rem;
    color: var(--epicv-text-faint);
    font-size: 0.75rem;
    font-weight: normal;
}
.suffix {
    color: var(--epicv-text-faint);
}
/*
 * The active item is marked as the selects mark theirs, with the brand fill and no check mark. The items are rendered
 * by a functional component, which does not carry this component's scope, hence the deep selectors.
 */
.control :deep(wa-dropdown-item[data-selected]) {
    background-color: var(--wa-color-brand-fill-loud);
    color: var(--wa-color-brand-on-loud);
}
    .control :deep(wa-dropdown-item[data-selected] .suffix) {
        color: inherit;
    }
</style>
