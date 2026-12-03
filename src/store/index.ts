/**
 * Epicurrents Interface Vuex store.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

import { App, ComponentPublicInstance } from "vue"
import { createStore, CommitOptions, DispatchOptions, GetterTree, Store, ActionContext } from "vuex"
// Actions
import { Actions, actions } from "./actions"
// Mutations
import { Mutations, mutations } from "./mutations"
// Modules - these are named in all capital letters in the store object
import { getters as appGetters, settings as appSettings, type Getters as AppGetters } from "#app/modules/app"
import INTERFACE_SETTINGS, { applicationViews, useContext } from "#config"
import { APP_MODULE } from "@epicurrents/core/runtime"
import { SETTINGS } from "@epicurrents/core"
import type {
    AppSettings,
    AssetService,
    DataResource,
    RuntimeResourceModule,
    SafeObject,
    SettingsValue,
    StateManager,
} from "@epicurrents/core/types"
import { Log } from "scoped-event-log"
import type {
    AugmentedRuntimeState as State,
    InterfaceSettings,
    AugmentedRuntimeAppModule,
} from "#types/config"
import type { BiosignalPlot, BiosignalPlotRenderer } from '#types/plot'
import type { ModuleConfiguration } from '#types/globals'
import { loadAsyncComponent } from "../util"
import { registerModuleProperties, type ModulePropertyRegistry } from "#config/properties"
import { biosignalPlotProvider } from "./biosignalPlots"
import { modulePlotRenderer, type ModulePlotSettings, WEBGL_PLOT_LOST_EVENT } from "#util"
import { loadUserSettings as fetchUserSettings } from "./userSettings"
import { nullPromise, safeObjectFrom } from "@epicurrents/core/util"

// Re-export the AugmentedRuntimeState as State for simplicity and in case it has to be altered in the future.
export { type State }

const SCOPE = "Store"

// Getters
export type Getters = AppGetters & {
    /**
     * Get the biosignal plot of a renderer; the runtime keeps one per renderer.
     * @param renderer - `webgl`, `canvas`, or `auto` (default) for WebGL where the browser gives out a context and the canvas otherwise.
     */
    getBiosignalPlot: () => (renderer?: BiosignalPlotRenderer) => BiosignalPlot
    /** Get the controls component for the given modality (defaults to the active resource's). */
    getResourceControls: () => (modality?: string) => (new () => ComponentPublicInstance<unknown>)
    /** Get the footer component for the given modality (defaults to the active resource's). */
    getResourceFooter: () => (modality?: string) => (new () => ComponentPublicInstance<unknown>)
    /**
     * Get the side pane component for resources of the given modality, or null if the modality's module shows its
     * resources in no side pane.
     */
    getResourcePane: () => (modality: string) => (new () => ComponentPublicInstance<unknown>) | null
    /** Get the viewer component for the given modality (defaults to the active resource's). */
    getResourceViewer: () => (modality?: string) => (new () => ComponentPublicInstance<unknown>)
    /**
     * Get the value of a specific setting, optionally specifying the depth.
     * @param field - The setting field to retrieve (e.g. 'eeg.trace.margin.top').
     * @param depth - Optional field index (negative values count from the end). E.g. ('eeg.trace.margin.top', 1) retrieves the value of `trace` object.
     */
    getSettingsValue: () => (field: string, depth?: number) => SettingsValue
}

/**
 * Epicurrents Interface Vuex store types.
 */
export type EpiCStore = Omit<
    Store<State>,
    'getters' | 'commit' | 'dispatch'
> & {
    commit<K extends keyof Mutations, P extends Parameters<Mutations[K]>[1]>(
        key: K | string,
        payload?: P,
        options?: CommitOptions
    ): ReturnType<Mutations[K]>
    dispatch<K extends keyof Actions, P extends Parameters<Actions[K]>[0]>(
        key: K | string,
        payload?: P,
        options?: DispatchOptions
    ): ReturnType<Actions[K]>
} & {
    getters: {
        [K in keyof Getters]: ReturnType<Getters[K]>
    }
}
export type InterfaceResourceModule = RuntimeResourceModule & {
    applyConfiguration: (config: ModuleConfiguration) => Promise<void>
    getControlsComponent: () => new () => ComponentPublicInstance<unknown>
    getFooterComponent: () => new () => ComponentPublicInstance<unknown>
    /**
     * The component that shows a resource of this module in a side pane, beside the resource it is a child of, in a
     * view that hosts one. A module without it is never shown in a side pane.
     */
    getPaneComponent?: () => new () => ComponentPublicInstance<unknown>
    getViewerComponent: () => new () => ComponentPublicInstance<unknown>
    resourceLifecycleHooks: {
        beforeDestroy: (resource: unknown) => void
        created: (resource: unknown) => void
        destroyed: (resource: unknown) => void
    }
}
export type ResourceModuleContext = {
    runtime: InterfaceResourceModule
    /** Interface-owned properties this module declares; see `#config/properties`. */
    properties?: ModulePropertyRegistry
    actions?: {
        [name: string]: ((
            injectee: ActionContext<State, State>,
            payload: any
        ) => unknown)
    }
    mutations?: {
        [name: string]: ((state: State, payload: unknown) => any)
    }
    schemas?: SafeObject & {
        [name: string]: unknown
    }
    settings?: SafeObject & {
        [name: string]: unknown
    }
}
const stateModules = new Map<string, InterfaceResourceModule>()
const stateServices = new Map<string, AssetService>()
/**
 * Initial store state that contains placeholders for all the relevant properties. It is replaced by the main
 * application's tuntime state.
 */
const state: State = {
    APP: APP_MODULE as AugmentedRuntimeAppModule,
    INTERFACE: INTERFACE_SETTINGS,
    MODULES: stateModules,
    SERVICES: stateServices,
    SETTINGS: SETTINGS,
    WORKERS: new Map(),
    // Properties required by RuntimeState.
    errorReason: '',
    id: '',
    isActive: false,
    modality: '',
    name: '',
    state: 'added',
    addConnector (_name, _url, _username, _password, _mode?, _wdClient?) {},
    addDataset (_dataset, _setAsActive?) {},
    addEventListener (_pattern, _handler, _caller?) {},
    addResource (_scope, _resource, _setAsActive?) {},
    configure (_config, _schema, _resource) {},
    deactivateResource (_resource) {},
    destroy () { return new Promise(() => {}) },
    dispatchEvent (_event, _phase, _detail) { return false },
    dispatchPayloadEvent (_event, _payload, _phase) { return false },
    dispatchPropertyChangeEvent(_property, _newValue, _oldValue, _phase?, _event?) { return false },
    getEventHooks (_event, _subscriber) { return { after () {}, before () {}, unsubscribe () {} } },
    getService (_name) { return undefined },
    getWorkerOverride (_name) { return null },
    init (_initValues) {},
    loadDatasetFolder (_folder, _loader, _studyLoaders, _config) { return new Promise(() => {}) },
    onPropertyChange (_property, _handler, _subscriber, _phase?) {},
    removeAllEventListeners (_subscriber?) {},
    removeEventListener (_pattern, _handler) {},
    removeConnector (_name) {},
    removeResource (_resource, _dataset) {},
    serialize () { return {} },
    setActiveDataset (_dataset) {},
    setActiveResource (_resource) {},
    setModule (_name, _module) {},
    setModulePropertyValue (_module, _property, _value) {},
    setService (_name, _service) {},
    setSettingsValue (_field, _value) { return false },
    setWorkerOverride (_name, _getWorker) {},
    subscribe(_event, _callback, _subscriber, _phase?) {},
    unsubscribe (_event, _callback, _subscriber, _phase?) {},
    unsubscribeAll (_subscriber?) {},
}

//type ModuleAction = (injectee: ActionContext<State, State>, payload: any) => unknown
//type ModuleMutation = (state: State, payload: any) => unknown

export interface InterfaceStoreManager {
    instance: EpiCStore | null
    addModule (name: string, module: ResourceModuleContext): void
    addService: (name: string, service: AssetService) => void
    /**
     * Initialize a Vuex store in the given Vue app instance.
     * @param appInstance Vue instance, will call vueInstance.use(store) if supplied
     * @param initValues optional values as an object of { field: value } pairs (e.g. { SETTINGS: { 'eeg.trace.margin.top': 10 } })
     * @returns Vuex store instance
     */
    init: (appInstance?: App, initValues?: { [module: string]: any }) => EpiCStore
    /**
     * Load and apply possible locally saved settings.
     */
    loadLocalSettings (): void
    /**
     * Load and apply the signed-in user's settings from the configured user-settings backend.
     * Resolves without doing anything when no backend is configured or it cannot be read.
     */
    loadUserSettings (): Promise<void>
}

export default class AppStore implements InterfaceStoreManager {
    /** Answers the biosignal plot of a renderer; made when a plot is first asked for. */
    private biosignalPlot = null as ReturnType<typeof biosignalPlotProvider> | null
    private isInitialized = false
    private modules = new Map<string, InterfaceResourceModule>()
    private runtime = null as State | null
    private services = new Map<string, AssetService>()
    private store: Store<State>

    init = (appInstance?: App) => {
        if (this.isInitialized) {
            Log.warn(`Tried to initialize an already initialized store.`, SCOPE)
            return this.store
        }
        // FIRST set logging threshold, so all possible messages are seen
        Log.setPrintThreshold(this.store.state.SETTINGS.app.logThreshold)
        // Use in provided Vue app instance
        if (appInstance) {
            appInstance.use(this.store)
        }
        this.isInitialized = true
        return this.store
    }

    constructor (runtimeState?: StateManager) {
        if (!runtimeState) {
            // This should only be used in testing.
            Log.warn(`Store was initialized without a runtime state. Only basic functionality is available.`, SCOPE)
        } else {
            this.runtime = runtimeState as State
            // Replace the empty interface property with our interface settings.
            this.runtime.INTERFACE = state.INTERFACE
            // Add interface properties.
            Object.assign(this.runtime.APP, {
                activeScope: '',
                activeModality: '',
                componentStyles: [],
                containerId: '',
                hasRedoableAction: false,
                hasUndoableAction: false,
                isFullscreen: false,
                plots: new Map<string, BiosignalPlot | null>(),
                settingsOpen: false,
                shadowRoot: null,
                showOverlay: false,
                sidePane: null,
                sidePaneMinimised: false,
                uiComponentVisible: {
                    controls: true,
                    footer: true,
                    navigator: true,
                },
                view: applicationViews.get('default'),
                visibilityBeforeView: {},
            })
        }
        const getters: GetterTree<State, State> & Getters = {
            getBiosignalPlot: () => (renderer?: BiosignalPlotRenderer) => {
                if (!this.biosignalPlot) {
                    this.biosignalPlot = biosignalPlotProvider(this.runtime!.APP.plots, () => {
                        // The state carries the loss to whoever holds the WebGL plot.
                        this.runtime?.dispatchEvent(WEBGL_PLOT_LOST_EVENT)
                    })
                }
                if (renderer) {
                    return this.biosignalPlot(renderer)
                }
                // Asked for without a renderer, the plot is the one the active resource's module draws on.
                const modality = appGetters.getActiveResource(this.store.state)()?.modality
                const settings = modality ? this.store.state.INTERFACE.modules.get(modality)?.settings : undefined
                return this.biosignalPlot(modulePlotRenderer(settings as ModulePlotSettings | undefined))
            },
            // Resolve the component for an explicit `modality` when given, falling back to the
            // active resource's modality. The caller (checkActiveResources) keys the result by
            // the resource's own modality, so it must pass that modality here — resolving via the
            // active resource would return the wrong component whenever `getActiveResource()` and
            // the resource being rendered momentarily disagree during a resource switch.
            getResourceControls: () => (modality?: string) => {
                const resModality = modality || appGetters.getActiveResource(this.store.state)()?.modality
                const resourceMod = resModality ? this.modules.get(resModality) : undefined
                if (!resourceMod) {
                    return loadAsyncComponent(() => nullPromise)
                }
                return resourceMod.getControlsComponent()
            },
            getResourceFooter: () => (modality?: string) => {
                const resModality = modality || appGetters.getActiveResource(this.store.state)()?.modality
                const resourceMod = resModality ? this.modules.get(resModality) : undefined
                if (!resourceMod) {
                    return loadAsyncComponent(() => nullPromise)
                }
                return resourceMod.getFooterComponent()
            },
            getResourcePane: () => (modality: string) => {
                return this.modules.get(modality)?.getPaneComponent?.() ?? null
            },
            getResourceViewer: () => (modality?: string) => {
                const resModality = modality || appGetters.getActiveResource(this.store.state)()?.modality
                const resourceMod = resModality ? this.modules.get(resModality) : undefined
                if (!resourceMod) {
                    return loadAsyncComponent(() => nullPromise)
                }
                return resourceMod.getViewerComponent()
            },
            getSettingsValue: () => (field: string, depth?: number) => {
                const intfValue = INTERFACE_SETTINGS.getFieldValue(field, depth)
                if (intfValue !== undefined) {
                    return intfValue
                }
                return this.runtime?.SETTINGS.getFieldValue(field, depth)
            },
            ...appGetters,
        }
        this.store = createStore({
            state: this.runtime || state,
            actions,
            getters,
            mutations,
            devtools: false,
        })
    }

    get APP () {
        return this.store.state.APP
    }

    get instance () {
        return this.store
    }

    get INTERFACE () {
        return this.store.state.INTERFACE
    }
    get ONNX () {
        return this.store.state.SERVICES.get('onnx')
    }
    get PYODIDE () {
        return this.store.state.SERVICES.get('pyodide')
    }
    get SETTINGS () {
        return this.runtime?.SETTINGS || SETTINGS
    }

    /**
     * Apply a map of `<module>.<field>` settings, skipping any field the owning module does not
     * list as user-definable and any value whose type does not match the declared constructor.
     *
     * Values are written through `useContext().setFieldValue`, which reaches the settings object
     * directly instead of going through the `SET_SETTINGS_VALUE` mutation, and each write is marked
     * `source: 'system'`. Both say the same thing by different means: applying a stored set is not
     * the user changing a setting, and anything that writes changes back out — device storage, the
     * settings backend — must not act on it, or restoring a set would send it straight back to
     * where it came from. The mark is what a listener on the event bus can see; the mutation
     * bypass only hides the write from the code sitting inside that mutation.
     *
     * @param settings - Map of full settings paths to values.
     * @param origin - Where the values came from, used in log messages ('local' / 'user account').
     */
    private applySettingsMap (settings: { [field: string]: unknown }, origin: string) {
        field_loop:
        for (const [field, value] of Object.entries(settings)) {
            const match = field.match(/^(.+?)\.(.+)$/)
            if (!match) {
                continue
            }
            const [_fullField, mod, modField] = match
            // App is a special case.
            const userDefinable = mod === 'app'
                                ? Object.assign({},
                                    { ... appSettings._userDefinable },
                                    { ... SETTINGS.app._userDefinable },
                                )
                                : Object.assign({},
                                    {
                                        ... this.store.state.INTERFACE.modules
                                                .get(mod)
                                                ?.settings
                                                ?._userDefinable
                                            || {},
                                    },
                                    {
                                        ... SETTINGS.modules[
                                                mod as keyof AppSettings
                                            ]?._userDefinable
                                    }
                                )
            if (!Object.keys(userDefinable).length) {
                continue
            }
            // Check that the setting can be modified.
            for (const [uField, uConstr] of Object.entries(userDefinable)) {
                if (uField === modField && (value as any)?.constructor === uConstr) {
                    useContext(this.store, mod).setFieldValue(field, value as SettingsValue, { source: 'system' })
                    Log.debug(`Applied ${origin} value ${value} to settings field ${field}`, SCOPE)
                    continue field_loop
                }
            }
            Log.warn(
                `Setting ${field} cannot be set by the user or the value type is incorrect.`,
            SCOPE)
        }
    }

    addModule (
        name: string,
        module: ResourceModuleContext
    ) {
        Log.debug((`Adding a new module ${name}.`), SCOPE)
        // Chain the two owners of a module's properties behind one setter. The module's own setter
        // answers for the interface-side properties it declared and reports whether the name was
        // its own; anything it does not claim is a resource property and goes to the core module,
        // which still absorbs an unknown name without a word.
        const interfaceSetter = module.runtime.setPropertyValue as unknown as
            ((property: string, value: unknown) => boolean) | undefined
        module.runtime.setPropertyValue = (property: string, value: unknown, resource?: DataResource) => {
            if (interfaceSetter?.(property, value)) {
                return
            }
            this.runtime?.setModulePropertyValue(modKey, property, value, resource)
        }
        if (module.properties) {
            registerModuleProperties(
                name.toLowerCase(),
                module.properties,
                () => module.runtime as unknown as Record<string, unknown>,
            )
        }
        const modKey = name.toLowerCase()
        this.modules.set(modKey, module.runtime)
        if (module.actions) {
            Object.assign(actions, module.actions)
        }
        if (module.mutations) {
            Object.assign(mutations, module.mutations)
        }
        const modConfig = safeObjectFrom({
            schemas: module.schemas,
            settings: module.settings,
        })
        // Forward the runtime's data fields (primitives, objects, arrays) onto `modConfig` so
        // consumers can read module-specific runtime state via
        // `state.INTERFACE.modules.get(name)` alongside its config and schemas. Methods are
        // excluded — they stay on the runtime object itself. Properties are installed as live
        // getters that read the runtime so primitives like a boolean toggle reflect later
        // action-handler mutations rather than freezing at registration time. The existing
        // keys (`schemas`/`settings`) take precedence over any runtime key with the same name.
        const runtimeRecord = module.runtime as unknown as Record<string, unknown>
        for (const key of Object.keys(runtimeRecord)) {
            if (typeof runtimeRecord[key] === 'function') {
                continue
            }
            if (key in modConfig) {
                continue
            }
            Object.defineProperty(modConfig, key, {
                get: () => runtimeRecord[key],
                enumerable: true,
                configurable: true,
            })
        }
        if (module.settings) {
            (state.INTERFACE as InterfaceSettings).modules.set(name, modConfig)
        }
        this.store.hotUpdate({ actions: actions, mutations: mutations })
    }

    addService (name: string, service: AssetService) {
        Log.debug((`Adding a new service ${name}.`), SCOPE)
        const serviceKey = name.toLowerCase()
        this.services.set(serviceKey, service)
    }

    loadLocalSettings () {
        // Check if the local storage contains settings.
        // Prioritize session storage over local storage, so we can mmaintain different settings in multiple open tabs.
        const storage = window.sessionStorage.getItem('epicurrents') || window.localStorage.getItem('epicurrents')
        if (storage) {
            const localStorage = JSON.parse(storage)
            if (localStorage.settings) {
                this.applySettingsMap(localStorage.settings, 'local')
            }
        }
    }

    async loadUserSettings () {
        const settings = await fetchUserSettings()
        if (!settings) {
            return
        }
        // Applied after the device copy so the account's settings win: a user who changed a setting
        // on another machine expects to find it that way here, not overridden by whatever this
        // browser happened to have stored from an earlier session.
        this.applySettingsMap(settings, 'user account')
    }
}
