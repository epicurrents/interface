/**
 * Epicurrents Interface framework setup.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

/*
 * ============================================================================
 * Framework setup — the lean, registration-driven entry point
 * ============================================================================
 *
 * This entry boots the application shell and core runtime and **imports no
 * modules, readers, importers, services, interface components or workers**.
 * Pulling any of those in here would bake them into the framework build
 * artifact and bloat every consumer's bundle — exactly what this entry exists
 * to avoid.
 *
 * Instead, the consumer passes a `register` callback that runs after the core
 * app is configured but before it launches. Inside it the consumer registers
 * only the modules their build needs (and imports only those packages), so each
 * consumer bundle contains exactly its chosen set and nothing else. The
 * interface (UI) modules under `#app/modules/*` are likewise NOT imported here —
 * the consumer imports the ones it needs and hands them to
 * `registerInterfaceModule()`, keeping them out of the framework artifact.
 *
 * An empty / absent `register` callback boots a bare shell with no modules —
 * the minimal-embed / bootstrap-smoke case.
 *
 * --------------------------------------------------------------------------
 * Consumer setup example (in the consumer's own file, NOT here)
 * --------------------------------------------------------------------------
 *
 *   import { createEpicurrentsApp, type SetupContext } from '@epicurrents/viewer'
 *   import * as eegModule from '@epicurrents/eeg-module'
 *   import { EdfImporter, EdfWorkerSubstitute } from '@epicurrents/edf-reader'
 *   import * as interfaceEegModule from '@epicurrents/viewer/modules/eeg'
 *   import { inlineWorker } from '@epicurrents/core/util'
 *   import edfWorkerSrc from '@epicurrents/edf-reader/dist/workers/edf.worker.js?raw'
 *
 *   const edfWorker = () => inlineWorker('EdfWorker', edfWorkerSrc).create()
 *
 *   createEpicurrentsApp(config, async ({ app, useSAB, registerInterfaceModule }) => {
 *       app.registerModule('eeg', eegModule)
 *       const edf = new EdfImporter()
 *       edf.setWorkerOverride('eeg', () => useSAB ? edfWorker() : new EdfWorkerSubstitute())
 *       const loader = new eegModule.EegStudyLoader('EegEdfLoader', ['eeg'], edf)
 *       app.registerStudyImporter('eeg/edf-file', 'Open EDF file', 'file', loader)
 *       registerInterfaceModule('eeg', interfaceEegModule)
 *   })
 *
 * --------------------------------------------------------------------------
 * Module catalogue (DOCUMENTATION ONLY — do not import these in this file)
 * --------------------------------------------------------------------------
 *
 * A documented catalogue of the modules a consumer can register, so a clinician
 * or researcher (paired with an AI assistant) can discover the exact strings and
 * packages without reading source. A consumer may build a `MODULE_REGISTRY` like
 * this in their OWN setup file — but it must NOT live here, or importing the
 * framework would pull every module in.
 *
 *   | spec    | enables                              | reads            | package
 *   |---------|--------------------------------------|------------------|------------------------------
 *   | 'eeg'   | EEG viewer, montages, filters, aEEG  | EDF/EDF+, DICOM  | @epicurrents/eeg-module,
 *   |         |                                      |                  |   edf-reader, dicom-reader
 *   | 'acc'   | Accelerometry viewer                 | CSV              | @epicurrents/acc-module, csv-reader
 *   | 'htm'   | Markdown / HTML document viewer      | Markdown, HTML   | @epicurrents/doc-module, htm-reader
 *   | 'pdf'   | PDF document viewer                  | PDF              | @epicurrents/doc-module, pdf-reader
 *   | 'audio' | Audio player                         | browser formats  | interface modules/native
 *   | 'image' | Image viewer                         | browser formats  | interface modules/native
 *   | 'video' | Video player                         | browser formats  | interface modules/native
 *   | 'rad'   | Radiology view, framing a host's     | — (host's page)  | interface modules/rad
 *   |         |   viewer page per study              |                  |
 *   | pyodide | Python-in-browser analysis service   | —                | @epicurrents/pyodide-service
 *
 * The all-in `setups/full.example.ts` is the reference consumer: it
 * registers every entry above as a worked example (the official build is the
 * app/builder's config-driven setup).
 */

// Make sure global is defined.
window.global ||= window

import { MB_BYTES, MICRO, safeObjectFrom } from '@epicurrents/core/util'
import type { ApplicationInterfaceConfig } from '#types/globals'
import { mergeConfig } from '#setups/merge'
import { Log } from 'scoped-event-log'
// Make sure we have valid initial configuration. The merge recurses into object-valued keys, so a
// host naming one property of `modules` keeps the defaults for everything it did not name.
const SETUP: Required<ApplicationInterfaceConfig> = mergeConfig(
    safeObjectFrom({
        activeModules: [],
        activeViews: [],
        allowInsecureAuth: true,
        appId: 'app',
        appName: 'EpiCurrents',
        assetPath: window.location.href,
        containerId: '',
        embedded: false,
        isProduction: false,
        locale: 'en',
        logThreshold: 'WARN',
        userMontagesBackend: '',
        userSettingsBackend: '',
        modules: {
            eeg: {
                cascadeMontages: {
                    'default:10-20': [
                        {
                            id: 'ekg',
                            label: 'EKG cascade',
                            candidates: ['EKG', 'ECG'],
                            rowCount: 10,
                            pageLength: 30,
                            sensitivity: 1000*MICRO,
                            highpass: 0.5,
                            lowpass: 40,
                        },
                    ],
                },
            },
        },
        // Empty means the Pyodide service uses its own pinned upstream distribution and
        // micropip-installs the packages upstream no longer bundles. Set this only to a
        // SELF-HOSTED distribution folder (e.g. `${window.location.origin}/vendor/pyodide/`),
        // because a value here also requires every package to resolve from that folder's
        // `pyodide-lock.json` — an upstream CDN path takes that branch against a lock with no mne
        // and fails to load.
        pyodideAssetPath: '',
        scope: 'local' as 'local' | 'workspace',
        signalCacheMaxSize: 500,
        usePyodide: false,
        usePyodideBiosignal: false,
        user: null,
        useSAB: true,
    } as Required<ApplicationInterfaceConfig>),
    // Read through `window`: optional chaining does not guard an undeclared global, so a bare
    // `__EPICURRENTS__` throws on a page that loads the lib without defining it first.
    window.__EPICURRENTS__?.SETUP
)
// Create the global Epicurrents object if not available.
if (typeof window.__EPICURRENTS__ === 'undefined') {
    window.__EPICURRENTS__ = {
        APP: null,
        EVENT_BUS: null,
        RUNTIME: null,
        SETUP: SETUP,
    }
} else {
    if (typeof window.__EPICURRENTS__.APP === 'undefined') {
        window.__EPICURRENTS__.APP = null
    }
    if (typeof window.__EPICURRENTS__.EVENT_BUS === 'undefined') {
        window.__EPICURRENTS__.EVENT_BUS = null
    }
    if (typeof window.__EPICURRENTS__.RUNTIME === 'undefined') {
        window.__EPICURRENTS__.RUNTIME = null
    }
    if (typeof window.__EPICURRENTS__.SETUP === 'undefined') {
        window.__EPICURRENTS__.SETUP = SETUP
    } else {
        // Merge existing setup with defaults.
        window.__EPICURRENTS__.SETUP = mergeConfig(
            SETUP,
            window.__EPICURRENTS__.SETUP
        )
    }
}

// Core runtime and the interface shell are the only framework dependencies —
// no modules, readers, services or workers are imported here (see header).
import { Epicurrents } from '@epicurrents/core'
import type { EpicurrentsApp } from '@epicurrents/core/types'
import type { ResourceModuleContext } from '#store'
import { DefaultInterface } from '#DefaultInterface'

// Initial logging threshold.
Log.setPrintThreshold(SETUP.logThreshold)

/**
 * What a `register` callback receives. The callback registers the modules,
 * study importers, workers, services and interface components a build needs,
 * importing only the packages it uses so the framework stays free of them.
 */
export type SetupContext = {
    /** The core application instance — already configured, not yet launched. */
    app: EpicurrentsApp
    /** True when shared-memory (SharedArrayBuffer) features are enabled. */
    useSAB: boolean
    /** The resolved SETUP configuration (read `activeModules`, `usePyodide`, …). */
    setup: Required<ApplicationInterfaceConfig>
    /**
     * Register a per-modality interface (UI) module so its viewer / controls /
     * footer components are available once that modality activates. The module
     * is imported by the consumer and never bundled into the framework.
     */
    registerInterfaceModule (name: string, module: ResourceModuleContext): void
}

/**
 * Consumer-supplied registration callback. Runs after the core app is configured
 * and before it launches. Register everything modality-specific here.
 */
export type RegisterModules = (context: SetupContext) => void | Promise<void>

/**
 * The startup configuration object accepted by {@link createEpicurrentsApp}.
 * Re-exported from the framework entry so an external consumer can type its own
 * setup file's `config` parameter without reaching into an internal path.
 */
export type { ApplicationInterfaceConfig }

/**
 * Create an Epicurrents application instance.
 *
 * The framework performs the shared bootstrap, applies pre-launch configuration
 * and launches the interface shell. Everything modality-specific — modules,
 * study importers, workers, services and interface components — is registered by
 * the optional `register` callback, which imports only the packages it needs.
 * Omitting `register` boots a bare shell with no modules.
 *
 * Resolves once the launch has completed, so the app it hands back is ready to open a resource in:
 * the interface modules are registered and the user's stored settings are in effect. A host may
 * open a resource immediately on the returned app without racing the startup.
 *
 * @param config   Optional configuration merged over the resolved SETUP.
 * @param register Optional callback that registers modules before launch.
 */
export const createEpicurrentsApp = async (
    config?: ApplicationInterfaceConfig,
    register?: RegisterModules,
) => {
    if (window.__EPICURRENTS__?.APP) {
        // One application per document. The global holds a single APP, EVENT_BUS and RUNTIME, so a
        // second instance overwrites all three: the first app's services keep running against a
        // runtime nothing reaches any more, its memory manager keeps a worker and a shared buffer
        // sized by `signalCacheMaxSize`, and nothing releases either until the document goes away.
        //
        // The existing app is handed back rather than a new one built, but its configuration is not
        // revisited — settings are applied before launch and the interface has already loaded its
        // modules against them, so a merge here would leave SETUP claiming values the running app
        // never received. A host that needs a differently configured app needs a new document.
        Log.warn(
            `An Epicurrents application already exists in this document; returning it and ignoring ` +
            `this configuration. Load a new document to start an application afresh.`,
            'entry'
        )
        return window.__EPICURRENTS__.APP as Epicurrents
    }
    // Update setup.
    mergeConfig(SETUP, config)
    // Resolve the runtime configuration a host's HTML entry used to set, so every consumer — the
    // standalone build and embedding hosts such as the platform — honours it identically.
    const urlParams = new URLSearchParams(window.location?.search || '')
    // Production unless running under the Vite dev server. `import.meta.hot` is defined only by the
    // dev server and undefined in any build, making it the reliable build-vs-dev signal — unlike
    // `import.meta.env.MODE`, which the dist builds as 'development' (NODE_ENV) and so never reads
    // 'production'. An explicit isProduction in the incoming config still wins.
    const isProduction = typeof config?.isProduction === 'boolean' ? config.isProduction : !import.meta.hot
    SETUP.isProduction = isProduction
    // The `log` flag overrides the print threshold; otherwise default by mode unless the host chose
    // one (the platform sets its own per its dev-server signal, which must not be clobbered here).
    const logFlag = urlParams.get('log')
    if (logFlag) {
        SETUP.logThreshold = logFlag.toLocaleUpperCase() as typeof SETUP.logThreshold
    } else if (config?.logThreshold === undefined) {
        SETUP.logThreshold = isProduction ? 'WARN' : 'INFO'
    }
    Log.setPrintThreshold(SETUP.logThreshold)
    // The `services`/`advanced` flags opt into the Pyodide compute service.
    if (urlParams.get('services')?.split(',').includes('pyodide') || urlParams.has('advanced')) {
        SETUP.usePyodide = true
    }
    // The `memory` flag sets the signal-cache size in megabytes; a value of 0 disables the
    // shared-memory (SharedArrayBuffer) route entirely so the plain JS-heap buffer design is used
    // instead — a safety hatch for environments where SAB misbehaves.
    const memoryFlag = urlParams.get('memory')
    const memoryMb = memoryFlag !== null ? Number.parseFloat(memoryFlag) : NaN
    const sabDisabledByFlag = memoryMb === 0
    if (Number.isFinite(memoryMb) && memoryMb > 0) {
        SETUP.signalCacheMaxSize = memoryMb
    }
    /** Application core. */
    const coreApp = new Epicurrents()
    // Check for SharedArrayBuffer support and the initial config value for the memory manager.
    // `crossOriginIsolated` is part of the test, not just the constructor's presence: browsers keep
    // `SharedArrayBuffer` defined on a non-isolated document but refuse to transfer one to a
    // worker. Registering the shared-memory workers on that promise produces a half-configured app
    // that falls back to main-thread caching — which looks like a frozen UI, not a failed check.
    const USE_SAB = typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated
                    && SETUP.useSAB && !sabDisabledByFlag
    if (USE_SAB) {
        Log.debug('Using shared memory features.', 'entry')
    } else if (SETUP.useSAB && !sabDisabledByFlag) {
        // Requested but unavailable — the deployment is missing the COOP/COEP header pair. Warn
        // rather than debug: signal caching silently drops onto the main thread when this happens.
        Log.warn(
            'Shared memory features are unavailable — the document is not cross-origin isolated. ' +
            'Signal caching will run on the main thread.',
            'entry'
        )
    } else {
        Log.debug('Shared memory features are disabled.', 'entry')
    }
    // Apply pre-launch configuration.
    coreApp.configure({
        'app.logThreshold': SETUP.logThreshold,
        'app.maxLoadCacheSize': SETUP.signalCacheMaxSize*MB_BYTES,
        'app.useMemoryManager': USE_SAB,
        // Applied pre-launch because the interface reads them while loading modules, before the host
        // regains control and could set them itself.
        'app.userMontagesBackend': SETUP.userMontagesBackend || '',
        'app.userSettingsBackend': SETUP.userSettingsBackend || '',
    })
    // The interface module map is populated by the consumer's registrar through
    // registerInterfaceModule(); reset it so repeated calls start clean.
    DefaultInterface.MODULES = {}
    // Let the consumer register the modules, importers, workers, services and
    // interface components their build needs — before the app launches.
    if (register) {
        await register({
            app: coreApp,
            useSAB: USE_SAB,
            setup: SETUP,
            registerInterfaceModule: (name, module) => {
                DefaultInterface.MODULES[name] = module
            },
        })
    }
    // Register the interface and launch the app. The launch is awaited, so the returned app is one
    // whose interface has finished loading: its modules are registered in the runtime and the
    // account copy of the user settings has been applied on top of the device copy.
    //
    // Resolving before that gives a host no way to tell the two states apart. The event bus and the
    // runtime exist from the constructor, so nothing a host can poll changes when the interface
    // becomes ready, and a resource opened in the gap is set up against the settings that were in
    // place before the account copy arrived — a montage chosen once and applied on every machine
    // but the one it was chosen on. Settings that resolve per resource, at setup, cannot be
    // reapplied afterwards either: an active montage is picked once and the pick is not revisited.
    //
    // The wait is bounded by the settings read's own request timeout, and a backend that cannot be
    // reached resolves rather than rejects, so an unreachable one delays the viewer opening but
    // never prevents it.
    coreApp.registerInterface(DefaultInterface)
    await coreApp.launch(SETUP)
    // The document half of the unload guard: closing the tab, reloading, and navigating the document
    // away. That is the standalone viewer's only exit, so the guard belongs here rather than in a
    // host. An embedding host's own in-app navigation never unloads the document and is the host's
    // to intercept — the platform SPA does it through its router.
    window.addEventListener('beforeunload', (event) => {
        if (!coreApp.unloadNeedsConfirmation) {
            return
        }
        // The wording is the browser's; a page cannot set it. Both calls are here because browsers
        // disagree on which one arms the dialog.
        event.preventDefault()
        event.returnValue = ''
    })
    return coreApp
}
