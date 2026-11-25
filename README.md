# Epicurrents — Interface Module

The Vue/Vite user interface for the Epicurrents viewer. It implements the `InterfaceModule` contract from `@epicurrents/core` (`DefaultInterface`) and renders whatever modality modules the consumer registers.

This package builds to the per-module **`dist/` package** — the form other builds consume. In the normal workflow the [builder](../) assembles it (together with the `@epicurrents/*` packages) into a distributable **edition**: a runtime `<script>` lib and a standalone folder. This package does not produce those itself, but it can still be run and built on its own for development and demos.

## Scripts

| Command | Output |
|---|---|
| `npm run dev` (or `start`) | Vite dev server with HMR |
| `npm run build` | the `dist/` package (`vite.config.dist.ts`) — per-module entries a bundler composes from; this is what the builder and host apps consume |
| `npm run build:app` | a self-contained standalone web app in `build/app/` (`vite.config.app.ts`), for quick demos |
| `npm run typecheck` | type-check only, honouring `INCLUDE_MODULES` (see [scripts/README.md](scripts/README.md)) |
| `npm run build:types` | the declarations alone (`scripts/build-types.mjs`), useful while iterating on the public type surface |
| `npm run test` | the suite: `test:types` first, then `test:unit` |
| `npm run test:types` | type-check the suite against `tsconfig.test.json`, which the build config does not cover |
| `npm run test:unit` | the vitest run with coverage |

The `@epicurrents/*` packages are cloned, installed and built by the builder (`frontend/viewer/scripts/`) — the interface no longer manages them itself, and worker bundles are emitted by Vite rather than copied.

## Using the interface as a package

Register the interface into a host application built on `@epicurrents/core` through `createEpicurrentsApp`, whose callback registers the modules your build needs:

```ts
import { createEpicurrentsApp, type SetupContext } from '@epicurrents/interface'
import * as interfaceEegModule from '@epicurrents/interface/modules/eeg'

createEpicurrentsApp(config, async ({ app, registerInterfaceModule }: SetupContext) => {
    // Register the core modules / readers your build needs, then their interface UI:
    registerInterfaceModule('eeg', interfaceEegModule)
})
```

Per-modality UI is exposed as subpath exports (`@epicurrents/interface/modules/<name>`) so a consumer's bundler pulls in only what it imports. The all-in reference setup that wires every module together is `src/setups/full.example.ts`, which the standalone dev and app builds use.

The detachable window the viewer shows its analysis tools in is exported as `@epicurrents/interface/window`, so a host page can show its own panels in the same window: `DetachedWindow`, and `getWindowHost` beneath it. There is one such window per document, whichever application opens it, and opening one closes the other. [AGENTS.md → The detachable window](AGENTS.md#the-detachable-window) has the contract.

### Types

Each subpath ships declarations, so a consumer can name `SetupContext`, `ApplicationInterfaceConfig`, `LeadFieldProvider` and the rest without reaching into a file path. They are emitted by [scripts/build-types.mjs](scripts/build-types.mjs) as part of `npm run build`, and two things about that are worth knowing before changing it.

It runs plain `tsc` over the `.ts` sources rather than `vue-tsc` over everything. A single-file component's inferred type is not part of this package's API, and the larger ones cannot be serialized at all — [EegViewer.vue](src/app/modules/eeg/components/EegViewer.vue) fails with TS7056. Component imports resolve instead through the ambient `*.vue` declaration in [src/types/vue.ambient.d.ts](src/types/vue.ambient.d.ts), giving the same generic component type a consumer sees. That declaration has to live in a file with no top-level import or export, or it is an augmentation of a module named `*.vue` rather than a wildcard, and applies to nothing. Type *checking* is unaffected: `npm run typecheck` still runs `vue-tsc` over the whole tree, templates included.

The script then rewrites every `#`-prefixed specifier in the emitted declarations. Those aliases are this package's own tsconfig, and a consumer resolving one gets "cannot find module" on every type the package exposes — indistinguishable, from the outside, from shipping no types at all. Aliases into the package become relative paths, and `#workspace/…` names of sibling packages become the package names a consumer knows them by. An alias the script cannot resolve fails the build rather than reaching a consumer.

Because vite writes the bundle entries flat (`dist/modules/eeg.js`) while tsc mirrors the source tree (`dist/app/modules/eeg/index.d.ts`), each subpath's `types` and `import` conditions point at different places. That asymmetry is expected; keep both in step when adding an entry.

## Customising which modules are registered

`src/setups/full.example.ts` is the all-in reference: it imports the modality modules (EEG, EDF, DICOM, HTM/Markdown, PDF, …), configures them and registers them through the `createEpicurrentsApp` callback (`registerInterfaceModule`, plus the core `registerModule` / `registerStudyImporter`). It respects `SETUP.activeModules` — an empty list enables a default set, otherwise only the listed modules register.

To trim a build to specific modalities without editing the setup, set `INCLUDE_MODULES` (see [scripts/README.md](scripts/README.md)): it drops the other `src/app/modules/<name>/` UI dirs from both the bundle and the type-check. The builder drives this per edition.

Worker sources are embedded via `inlineWorker(…?raw)` so Vite's dev server and single-file builds work reliably. Pyodide needs a WASM/asset path via `SETUP.pyodideAssetPath` (defaults to JSDelivr; loading WASM over `file://` is not allowed). SharedArrayBuffer / memory-manager features fall back to substitutes when SAB is unavailable.

## Configuring active modules at runtime

Set `window.__EPICURRENTS__.SETUP` before the entry script runs — for example inline in the hosting HTML before loading the bundle:

```html
<script>
    window.__EPICURRENTS__ = window.__EPICURRENTS__ || {}
    window.__EPICURRENTS__.SETUP = {
        activeModules: ['eeg', 'htm', 'pdf'],
        usePyodide: false,
        isProduction: true,
        appName: 'My Epicurrents App',
    }
</script>
```

## Useful files

- Standalone entry: `src/setups/standalone.ts`; all-in reference setup: `src/setups/full.example.ts`
- Interface implementation: `src/DefaultInterface.ts`
- Vite configs: `vite.config.dist.ts` (the `dist/` package), `vite.config.app.ts` (standalone app), `vite.config.ts` (dev)
- Type-check: `scripts/typecheck.mjs`

## Radiology studies

The `rad` module (`@epicurrents/interface/modules/rad`) lists a radiology study by the address of a page the host serves to render it, and the radiology view frames that page; the application reads nothing of the study. Register it with `registerRadiology(ctx, options?)` and load a study through the `rad/viewer-url` importer with the page's URL. Only an `http:` or `https:` page of the application's own origin is framed, unless the host names further origins when it registers the module:

```ts
registerRadiology(ctx, { allowedViewerOrigins: ['https://viewer.example.org'] })
```

A study whose page is of any other origin is refused when it is listed or loaded. Each study shown gets a frame of its own, so one viewer runs at a time. The footer's trail leads back to the dataset and, for a study attached to another resource (its `parent`, which the host sets), to that resource; the framed page takes the nearest step by posting `{ type: 'epicurrents:radiology:return' }` to its parent, which is honoured only from the frame's own window and the origin of the page it was pointed at, while that study is the one shown. Switching between the dark radiology view and a light one crossfades the page where the browser has the View Transitions API. Details in [AGENTS.md → Radiology module](AGENTS.md#radiology-module).

## Polysomnography

The `psg` module (`@epicurrents/interface/modules/psg`) holds how a sleep study is presented in the EEG viewer, which it opens in: on one 30-second epoch, with page lengths up to five minutes and a time grid that coarsens as the page lengthens. It has no viewer of its own. Call `registerPsgPresentation()` from the registrar that adds the polysomnography importers; it registers the presentation with the EEG module for the study's setup, `default:psg`. A module whose studies open in the EEG viewer presents its own setup the same way, through `registerSetupPresentation(setup, presentation)` from `@epicurrents/interface/modules/eeg`.

## Development notes

**Icons**

Icons are served via the `epicurrents` WebAwesome icon library registered in `src/app/AppIcon.vue`. The icon set is [Material Symbols](https://github.com/google/material-design-icons/tree/master/symbols) (`@material-symbols/svg-400`), copyright Google LLC, licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). Each icon SVG must be explicitly imported as a raw string in `src/app/icons.ts` so that Vite can inline it into the bundle at build time. This is required for both the UMD/singlefile build (where `import.meta.url`-based asset URLs are not available) and for PWA offline support (icons are bundled directly rather than fetched from a separate URL).

When you need to use a new icon in any component:

1. Identify the Material Symbols icon name (snake\_case, e.g. `lock_open`).
2. Add a `?raw` import for each style variant you need (`outlined` is the default; `filled` is used for `variant="solid"`). The filled variant lives in the same `outlined/` directory with a `-fill` suffix:

```ts
import lock_open from '@material-symbols/svg-400/outlined/lock_open.svg?raw'
// If you also need a filled variant:
import lock_open_filled from '@material-symbols/svg-400/outlined/lock_open-fill.svg?raw'
```

3. Add an entry to the `ICON_SVGS` table in the same file:

```ts
lock_open: { outlined: lock_open, filled: lock_open_filled },
```

4. If the icon is referenced in a component by a Font Awesome kebab-case name (e.g. `lock-open`), add a mapping entry to the `FA_TO_MATERIAL` object in `src/app/AppIcon.vue`:

```ts
'lock-open': 'lock_open',
```

If you use the Material snake\_case name directly in the component (i.e. `name="lock_open"`), step 4 is not needed — the resolver falls back to the name as-is when no FA mapping exists.

**WebAwesome `registerIconLibrary` when used as a library**

When this package is embedded as a library inside a host application that also uses WebAwesome, both bundles will contain their own copy of `registerIconLibrary`. Calling the copy bundled with the interface registers the icon library in the interface's own WA instance, but the host's WA instance — which owns the `<wa-icon>` elements rendered in the DOM — is unaware of it, so icons remain blank.

The fix is to expose the host application's `registerIconLibrary` on `window.__EPICURRENTS__` before the interface initialises:

```ts
import { registerIconLibrary } from '@awesome.me/webawesome'

window.__EPICURRENTS__ = window.__EPICURRENTS__ || {}
window.__EPICURRENTS__.registerIconLibrary = registerIconLibrary
```

`src/app/icons.ts` checks for this global first and falls back to its own bundled copy only when running standalone (i.e. when the interface owns the WA instance):

```ts
const register = window.__EPICURRENTS__?.registerIconLibrary ?? registerIconLibrary
```

If the host application does not use WebAwesome at all, no action is required — the bundled fallback is used automatically.

## Dependencies and TODOs

This interface module has a couple of dependencies that may limit its use or are in the process of being replaced:
- Vuex store for reactive state management in Vue components. This should be replaced with the newer Pinia store, however, the interface currently depends on events from Vuex. The goal is to replace these Vuex events with ones from the Epicurrents event bus (this work is underway) and finally switch from Vuex to Pinia for state management. The staged plan and its open questions are in [ROADMAP.md](ROADMAP.md).
