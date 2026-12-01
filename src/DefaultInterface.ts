/**
 * Epicurrents Interface.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

// Vue.
import { createApp, App, ComponentPublicInstance } from "vue"
import { I18n } from "vue-i18n"
import { init as initI18n, availableLocales } from "#i18n"
import AppStore, { InterfaceStoreManager, ResourceModuleContext } from "#store"
import { loadUserMontages } from "#store/userMontages"

// WebAwesome
import { waDirective } from '#util'
import '@awesome.me/webawesome/dist/styles/webawesome.css'
import '@awesome.me/webawesome/dist/components/breadcrumb/breadcrumb.js'
import '@awesome.me/webawesome/dist/components/breadcrumb-item/breadcrumb-item.js'
import '@awesome.me/webawesome/dist/components/button/button.js'
import '@awesome.me/webawesome/dist/components/callout/callout.js'
import '@awesome.me/webawesome/dist/components/checkbox/checkbox.js'
import '@awesome.me/webawesome/dist/components/color-picker/color-picker.js'
import '@awesome.me/webawesome/dist/components/details/details.js'
import '@awesome.me/webawesome/dist/components/dialog/dialog.js'
import '@awesome.me/webawesome/dist/components/divider/divider.js'
import '@awesome.me/webawesome/dist/components/drawer/drawer.js'
import '@awesome.me/webawesome/dist/components/dropdown/dropdown.js'
import '@awesome.me/webawesome/dist/components/dropdown-item/dropdown-item.js'
import '@awesome.me/webawesome/dist/components/icon/icon.js'
import '@awesome.me/webawesome/dist/components/input/input.js'
import '@awesome.me/webawesome/dist/components/option/option.js'
import '@awesome.me/webawesome/dist/components/popup/popup.js'
import '@awesome.me/webawesome/dist/components/progress-bar/progress-bar.js'
import '@awesome.me/webawesome/dist/components/radio/radio.js'
import '@awesome.me/webawesome/dist/components/radio-group/radio-group.js'
import '@awesome.me/webawesome/dist/components/scroller/scroller.js'
import '@awesome.me/webawesome/dist/components/select/select.js'
import '@awesome.me/webawesome/dist/components/spinner/spinner.js'
import '@awesome.me/webawesome/dist/components/split-panel/split-panel.js'
import '@awesome.me/webawesome/dist/components/switch/switch.js'
import '@awesome.me/webawesome/dist/components/tab/tab.js'
import '@awesome.me/webawesome/dist/components/tab-group/tab-group.js'
import '@awesome.me/webawesome/dist/components/tab-panel/tab-panel.js'
import '@awesome.me/webawesome/dist/components/textarea/textarea.js'
import '@awesome.me/webawesome/dist/components/tree/tree.js'
import '@awesome.me/webawesome/dist/components/tooltip/tooltip.js'
import { allDefined, setBasePath } from '@awesome.me/webawesome/dist/webawesome.js'
setBasePath('@awesome.me/webawesome/dist')
// Use app-icon component for icons.
import AppIcon from "#app/AppIcon.vue"
import { registerIcons } from "#app/icons"

// Application.
import { Log } from "scoped-event-log"
import SETTINGS from './config'
import VueApp from "./app/App.vue"

import type {
    AssetService,
    BiosignalResource,
    DataResource,
    EpicurrentsApp,
    InterfaceModule,
    StateManager,
} from "@epicurrents/core/types"
import { MutationPayload } from "vuex"
import type { ApplicationInterfaceConfig, ModuleConfiguration } from './types/globals'
import type { DefaultInterfaceModuleConstructor } from './types/interface'
import { createBiosignalWiring } from './epicurrents/biosignalWiring'
import EpicurrentsPlugin from './epicurrents/EpicurrentsPlugin'

const SCOPE = 'interface'

export const DefaultInterface: DefaultInterfaceModuleConstructor
    = class EpicurrentsInterface implements InterfaceModule {

    /** Available interface modules. */
    static MODULES: Record<string, ResourceModuleContext> = {}

    app = null as null | App
    epic = null as null | EpicurrentsApp

    /**
     * Update Vuex store fullscreen property when document fullscreen state changes.
     * @returns void
     */
    fullscreenChange = () => {
        if (!this.store) {
            return
        }
        const appCont = document.querySelector(
            `#epicurrents${this.store?.instance?.state.APP.containerId}`
        ) as HTMLDivElement
        if (document.fullscreenElement === appCont) {
            this.store.instance?.commit('set-fullscreen', true)
        } else {
            this.store.instance?.commit('set-fullscreen', false)
        }
    }

    i18n = null as null | I18n<any, any, any, boolean>
    instance = null as null | ComponentPublicInstance
    isReady = false
    readyWaiters = [] as ((success: boolean) => void)[]
    store = null as null | InterfaceStoreManager

    constructor (
        epicApp: EpicurrentsApp,
        manager?: StateManager,
        config?: ApplicationInterfaceConfig,
    ) {
        // Use global config if a custom one is not provided.
        config ??= window.__EPICURRENTS__.SETUP
        // Make sure that the container element exists.
        // Prepend a hyphen to the container id, otherwise just use 'epicurrents'.
        // Using the literal 'epicurrents' in the selector is to avoid invalid selector errors.
        const containerId = config.containerId?.length ? `-${config.containerId}` : ''
        const appCnt = document.querySelector(`#epicurrents${containerId}`) as HTMLDivElement | null
        if (!appCnt) {
            Log.error(`Container with the id ${containerId} was not found, viewer cannot be launched!`, SCOPE)
            return
        }
        // Update page title.
        if (config.appName) {
            document.title = config.appName
        }
        if (window.__EPICURRENTS__.SETUP.isProduction && SETTINGS.app.isContextMenuDisabled) {
            // Disable the native right-click context menu in production so it can't interfere with
            // the viewer's own right-click actions (e.g. the plot context menu). `isProduction` is
            // resolved centrally in the framework setup; `import.meta.env.MODE` is unreliable here
            // because the dist builds as 'development'.
            appCnt.oncontextmenu = (e) => {
                e.preventDefault()
                return false
            }
        }
        const root = document.createElement('div')
        // For an embedded application, create a shadow root and append the root to it.
        // This is to avoid style conflicts with the host page.
        if (config.embedded) {
            const shadow = appCnt.attachShadow({ mode: 'open' })
            shadow.appendChild(root)
            // Create a style tag for shadow root styles
            shadow.appendChild(
                document.createElement('style')
            )
        } else {
            // Remove all other styles from the page to avoid conflicts.
            for (const style of [
                ...document.head.getElementsByTagName('link'),
                ...document.head.getElementsByTagName('style')
            ]) {
                // This works differently in dev and production mode.
                if (
                    // Keep the standalone epicurrents document styles.
                    style.dataset['epicurrentsStyles'] === undefined
                    // Remove links to stylesheets that are not created by the app.
                    && (
                        style.tagName !== 'LINK'
                        || (
                            (style as HTMLLinkElement).rel === 'stylesheet'
                            && !(style as HTMLLinkElement).href?.split('/').slice(-1)[0]?.includes('epicurrents')
                        )
                    )
                    // In dev mode, the style tag is created by Vite and has a unique id.
                    && style.dataset['viteDevId'] === undefined
                    // In production we must check if the styles contain references to the app.
                    && !style.innerHTML.includes('epicv-')
                ) {
                    style.remove()
                }
            }
            // For a non-embedded application, append the root to the container directly.
            appCnt.appendChild(root)
            // Application should take up the whole page.
            const body = document.querySelector('body') as HTMLBodyElement
            body.style.margin = '0'
            body.style.padding = '0'
            body.style.width = '100vw'
            body.style.height = '100vh'
            body.style.overflow = 'hidden'
        }
        // Make sure app container and root take up all the available space
        appCnt.style.width = "100%"
        appCnt.style.height = "100%"
        root.style.width = "100%"
        root.style.height = "100%"
        this.epic = epicApp
        this.app = createApp(VueApp)
        // Register the icon library and the app-icon component.
        registerIcons()
        this.app.component('app-icon', AppIcon)
        // Provide easy access to the Epicurrents app and runtime.
        this.app.use(new EpicurrentsPlugin(epicApp), this)
        // Initialize i18n
        let locale = config.locale || 'en'
        if (!availableLocales.includes(locale)) {
            Log.warn(`Given locale ${locale} is not available, falling back to English.`, 'EpicurrentsInterface')
            locale = 'en'
        }
        this.i18n = initI18n(this.app, locale)
        // Initialize Vuex store
        this.store = new AppStore(manager)
        this.store.init(this.app)
        // WebAwesome directive.
        this.app.directive('property', waDirective)
        // App runtime configuration.
        const state = this.store.instance!.state
        state.APP.id = config.appId || 'app'
        state.APP.containerId = containerId
        // Save a reference to the shadow root in the store.
        if (config.embedded) {
            state.APP.shadowRoot = appCnt.shadowRoot
        }
        // Relay store dispatches from the event bus.
        this.epic.eventBus.addEventListener('store-dispatch', (e: Event) => {
            const { key, payload } = (e as CustomEvent).detail
            this.store?.instance?.dispatch(key, payload)
        })
        // Wire a biosignal resource to the interpreter on its first activation: a dataset may list hundreds of
        // recordings, and wiring each would boot Pyodide for recordings nobody opens.
        const prepareBiosignalResource = createBiosignalWiring(Boolean(config.usePyodideBiosignal))
        // The 'before' phase adds the dependencies ahead of the activation itself, so the resource never reads as ready
        // to a view between being activated and being wired.
        epicApp.eventBus.subscribe('set-active-resource', event => {
            const resource = (event.detail as { payload?: BiosignalResource | null }).payload
            if (resource) {
                prepareBiosignalResource(resource)
            }
        }, 'ViteInterface', undefined, 'before')
        // Store subscriptions.
        this.store.instance?.subscribe((mutation: MutationPayload) => {
            if (mutation.type === 'load-dataset-folder') {
                Log.error(`Load dataset feature has not been implemented yet.`, SCOPE)
            } else if (mutation.type === 'load-study-folder') {
                const study = mutation.payload.study
                const promise = mutation.payload.promise
                // The name goes in a config object, not on its own: the loader merges this argument
                // into the study context, and a bare string merges as its own indexed characters.
                epicApp.loadStudy(study.loader, study.folder, { name: study.name }).then(() => {
                    promise.resolve()
                })
            } else if (mutation.type === 'load-study-file') {
                const study = mutation.payload.study
                const promise = mutation.payload.promise
                // The File is handed over as-is (rather than as the object URL minted for it), so the
                // reader can slice it instead of fetching byte ranges from a `blob:` URL over the
                // very same bytes. The URL rides along for the caller that has to revoke it.
                epicApp.loadStudy(study.loader, study.file, { name: study.name, url: study.url })
                       .then(recording => {
                           if (recording) {
                               promise.resolve(recording)
                           } else {
                               promise.reject()
                           }
                       })
            } else if (mutation.type === 'load-study-url') {
                const study = mutation.payload.study
                const promise = mutation.payload.promise
                epicApp.loadStudy(study.loader, study.url, { name: study.name }).then(recording => {
                    if (recording) {
                        promise.resolve(recording)
                    } else {
                        promise.reject()
                    }
                })
            }
        })
        // Monitor full screen changes to keep store state up-to-date
        document.addEventListener('fullscreenchange', this.fullscreenChange, false)
        document.addEventListener('mozfullscreenchange', this.fullscreenChange, false)
        document.addEventListener('MSFullscreenChange', this.fullscreenChange, false)
        document.addEventListener('webkitfullscreenchange', this.fullscreenChange, false)
        // Mount app as the final step, after possible interface modules have been loaded.
        this.awaitReady().then(async () => {
            // Finally, wait for the WA elements to be defined before displaying the UI (to avoid flicker).
            await allDefined()
            this.instance = this.app!.mount(root)
        })
        // Add active modules to store.´
        this.loadModules(config.activeModules || [], config).then((success) => {
            this.isReady = success
        })
    }

    /**
     * Returns a promise that resolves once all interface modules have been loaded.
     * @returns Promise<boolean> Resolves to true if all modules loaded successfully, false otherwise.
     */
    async awaitReady (): Promise<boolean> {
        if (this.isReady) {
            return true
        }
        Log.debug(`Waiting for interface modules to load.`, SCOPE)
        let onReady = (_success: boolean) => {}
        const readyPromise = new Promise((resolve: (success: boolean) => void)=> {
            onReady = resolve
        })
        this.readyWaiters.push(onReady)
        return readyPromise
    }

    /**
     * Display the main viewer UI.
     * @returns void
     */
    displayUI () {
        this.store?.instance?.commit('display-viewer')
    }

    /**
     * Load interface `modules` as specified in the `config`uration.
     * @param modules Array of resource modules to load.
     * @param config Optional application interface configuration.
     * @returns Promise<boolean> Resolves to true if all modules loaded successfully, false otherwise.
     */
    async loadModules (modules: string[], config: ApplicationInterfaceConfig) {
        const results = await Promise.all((
            modules.length ? modules : Object.keys(DefaultInterface.MODULES)
        ).map(async (name) => {
            const mod = DefaultInterface.MODULES[name]
            if (!mod) {
                Log.error(`Module ${name} not found among available interface modules.`, SCOPE)
                return false
            }
            try {
                let modConfig = config.modules?.[mod.runtime.moduleName.code as keyof typeof config.modules]
                if (typeof modConfig === 'string') {
                    const response = await fetch(new URL(modConfig, config.assetPath))
                    modConfig = await response.json() as ModuleConfiguration
                }
                mod.runtime.applyConfiguration(modConfig || {})
                this.store?.addModule(mod.runtime.moduleName.code, mod)
                Log.debug(`Loaded interface module ${mod.runtime.moduleName.full}.`, SCOPE)
                return true
            } catch (e) {
                console.log(e)
                Log.error(`Failed to load interface module ${mod.runtime.moduleName.full}.`, SCOPE, e as Error)
                return false
            }
        }))
        if (results.includes(false)) {
            Log.error(`At least one interface module did not load correctly.`, SCOPE)
            for (const waiter of this.readyWaiters) {
                waiter(false)
            }
            return false
        }
        this.store?.loadLocalSettings()
        // The account copy is loaded on top of the device copy, and awaited: a resource opened
        // before it lands would be set up against the previous machine's montage and layout.
        // Resolves immediately when no `app.userSettingsBackend` is configured.
        await this.store?.loadUserSettings()
        // The user's own montages are not awaited: a recording waits for them itself before it chooses its default
        // montage, and the settings view lists them once they are in.
        loadUserMontages().catch((error: unknown) => {
            Log.warn(`The user's montages could not be loaded: ${error}.`, SCOPE)
        })
        Log.debug(`All interface modules loaded.`, SCOPE)
        this.isReady = true
        for (const waiter of this.readyWaiters) {
            waiter(true)
        }
        return true
    }

    /**
     * Open a resource in the interface. This will set the resource as active and display its data if applicable.
     * @param resource - The resource to open.
     */
    openResource (resource: DataResource) {
        this.store?.instance?.dispatch('set-active-resource', resource)
    }

    /**
     * Register a resource module in the interface store.
     * @param name Name of the resource module.
     * @param mod Resource module context.
     */
    registerModule (name: string, mod: ResourceModuleContext) {
        this.store?.addModule(name, mod)
    }

    /**
     * Register an asset service in the interface store.
     * @param name Name of the service.
     * @param service Asset service instance.
     */
    registerService (name: string, service: AssetService) {
        this.store?.addService(name, service)
    }
}
