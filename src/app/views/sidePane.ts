/**
 * The side pane a view shows beside a resource: which of the resource's children it shows and in which theme.
 *
 * A child is shown in the pane when its module provides a pane component (`getPaneComponent`), which the caller passes
 * in as `hasPane`. The pane is chosen by modality rather than by resource, so it carries over from one resource to the
 * next that has a child of that modality.
 *
 * A view hosting a pane provides it a `SidePaneHost` under `SIDE_PANE_HOST`, which tells the pane its theme for content
 * it shows outside the view, as in a detached window. A pane whose content has moved elsewhere minimises itself
 * (`set-side-pane-minimised`): the view gives the pane's width to its viewers, and the footer offers to restore it.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import type { DataResource } from '@epicurrents/core/types'
import type { InjectionKey, Ref } from 'vue'

export type Theme = 'dark' | 'light'

/** What a view hosting a side pane offers the pane. */
export interface SidePaneHost {
    /** The theme the pane is shown in, for content the pane shows outside the view; null while it shows nothing. */
    theme: Readonly<Ref<Theme | null>>
}

/** Injection key of the `SidePaneHost` a view provides its side pane. */
export const SIDE_PANE_HOST: InjectionKey<SidePaneHost> = Symbol('side-pane-host')

/**
 * The modalities of `resource`'s children that can be shown in a side pane, each once, in the order of the children.
 * @param resource - The resource shown in the view.
 * @param hasPane - Whether the module of a modality provides a pane component.
 */
export const sidePaneModalities = (
    resource: Pick<DataResource, 'childResources'> | null | undefined,
    hasPane: (modality: string) => boolean,
): string[] => {
    const modalities = [] as string[]
    for (const child of resource?.childResources ?? []) {
        if (child.state !== 'destroyed' && !modalities.includes(child.modality) && hasPane(child.modality)) {
            modalities.push(child.modality)
        }
    }
    return modalities
}

/**
 * The child of `resource` the side pane shows: its first child of `modality`, or null when the pane is closed, the
 * modality's module provides no pane or the resource has no such child.
 * @param resource - The resource shown in the view.
 * @param modality - The modality the pane is set to, or null when it is closed.
 * @param hasPane - Whether the module of a modality provides a pane component.
 */
export const sidePaneChild = (
    resource: Pick<DataResource, 'childResources'> | null | undefined,
    modality: string | null,
    hasPane: (modality: string) => boolean,
): DataResource | null => {
    if (!modality || !hasPane(modality)) {
        return null
    }
    return resource?.childResources.find(child => child.modality === modality && child.state !== 'destroyed') ?? null
}

/**
 * The theme of a side pane. Under `own`, the default, the pane takes the theme of the view its resource opens in, so a
 * radiology study is dark beside a light recording; under `view` it takes the theme of the view it is in, and the two
 * halves change together. A resource opening in no known view takes the view's theme.
 * @param policy - The `sidePaneTheme` setting of the module of the resource the pane is beside.
 * @param ownTheme - Theme of the view the pane's resource opens in, or null when that view is not known.
 * @param viewTheme - Theme of the view the pane is in.
 */
export const sidePaneTheme = (
    policy: 'own' | 'view' | undefined,
    ownTheme: Theme | null,
    viewTheme: Theme,
): Theme => {
    return policy === 'view' ? viewTheme : (ownTheme ?? viewTheme)
}
