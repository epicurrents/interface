# @epicurrents/interface — architecture notes for AI coding assistants

This package is the Epicurrents viewer user interface: a Vue 3 + Vuex application that implements the `InterfaceModule` contract from `@epicurrents/core`. It builds either as a standalone app or as an embeddable library that a host page mounts into a container element. It owns no signal processing of its own — it renders whatever modality modules the consumer registered with the core application, resolving each resource's viewer, controls and footer components through the module registry at runtime.

Signals are drawn with WebGL (`WebGlPlot`), or on a 2D canvas (`CanvasPlot`) where the browser gives out no WebGL context, and the Vuex state *is* the core `RuntimeStateManager` instance, so Vue reactivity and the core runtime observe the same object — though only reads are shared, since core writes bypass the reactive proxy (see [Core runtime mutations do not trigger Vue reactivity](#core-runtime-mutations-do-not-trigger-vue-reactivity)).

[README.md](README.md) is the user-facing description (structure, usage, build workflow); [ROADMAP.md](ROADMAP.md) carries design intent rather than current state, and the store described below is being migrated to Pinia along the staging set out there.

---

## Package layout

```
src/
  DefaultInterface.ts     # implements InterfaceModule — root Vue app entry
  app/
    App.vue               # root component
    AppMenubar.vue        # top menu
    icons.ts              # icon registry (see "Adding icons" below)
    modules/              # per-modality UI (acc/, doc/, eeg/, emg/, ncs/, pdf/, rad/, tab/)
      eeg/
        components/       # EegViewer, EegPlot, EegControls, EegNavigator, EegTrend, etc.
          tools/          # PowerSpectrumTool, TopomapTool, SignalCursorTool, etc.
          overlays/       # EegAnalysisTools, EegChannelProperties
      …
    views/
      SplitPanelView.vue  # wrapper around wa-split-panel
      biosignal/          # BiosignalInterface, annotation overlays, axis plots, sidebar
      media/              # MediaInterface (audio/video)
      radiology/          # RadiologyInterface (frames a host's viewer page)
      default/            # DefaultInterface fallback
    navigator/            # DatasetNavigator, DatasetSelector, NavigatorEntry, NavigatorItem, rows
    overlays/             # ConnectorDialog, DatasetDialog, WelcomeDialog, etc.
    windows/              # DetachedWindow and the document's window host (the `./window` subpath)
    settings/             # SettingsDialog + individual control components
    footers/              # AppFooter, SystemFooter, FooterMenu
    controls/             # ButtonControl, DropdownControl, OnOffControl (toolbar)
  components/
    plots/biosignal/      # WebGlPlot (hardware-accelerated signal rendering), CanvasPlot (2D canvas)
    report/               # DynamicReportForm, FormParser, SchemaManager (structured reporting)
  store/                  # Vuex store: index, actions, mutations, biosignalPlots (the choice of plot)
  i18n/                   # English + Finnish translations
  config/                 # interface-level settings defaults
  setups/                 # entry setups — standalone.ts (standalone entry), full.example.ts (all-in reference), index.ts
  epicurrents/
    EpicurrentsPlugin.ts  # Vue plugin that wires the app to the core runtime
```

Signal rendering uses two strategies:
- `CanvasPlot` — 2D Canvas API; draws the same traces, slower
- `WebGlPlot` — WebGL hardware-accelerated (default)

The store getter `getBiosignalPlot(renderer)` chooses between them ([src/store/biosignalPlots.ts](src/store/biosignalPlots.ts)). It keeps one plot per renderer in `APP.plots`, the WebGL plot under `biosignal` and the canvas plot under `biosignal-canvas`, each created when first asked for. `auto`, the default, is the WebGL plot where `WebGlPlot.isAvailable()` and the canvas plot otherwise; the first time it is the canvas plot, one warning is logged with `announce`, so the user is told once that drawing is slower. `webgl` and `canvas` are answered as asked, so `webgl` without WebGL is a blank plot. A WebGL plot that loses its context takes a new one; where the browser gives none, `isAvailable()` answers false from then on and the store dispatches `webgl-plot-lost` (`WEBGL_PLOT_LOST_EVENT` in `#util`) on the application state, which every mounted plot component answers with `refreshTraces()`.

A biosignal module names its renderer in its settings: `plotRenderer` (`auto` for EEG and EMG, `canvas` for NCS and accelerometry) and `trace.width`, in CSS pixels, as one value or a value per channel type. `modulePlotRenderer(settings)` in [src/util/plot-settings.ts](src/util/plot-settings.ts) turns the two into the renderer to ask for, which is `canvas` where the renderer is `auto` and any trace is wider than one pixel, since the WebGL plot draws every line one pixel wide; `traceWidthFor(width, type)` answers the width of one trace. A plot component takes its plot with `getBiosignalPlot(modulePlotRenderer(this.SETTINGS))` in `drawPlot()` and sets each trace's `width` in `addTraces()`. A change of `plotRenderer`, or of a trace width that names the other plot, redraws the plot on the one now named and empties the one held before. Called with no argument, the getter answers the plot of the active resource's module, which is how a tool reads the traces on screen. The settings views of EEG, EMG, NCS and accelerometry offer both. The view offers `auto` as WebGL and leaves `webgl` to a configuration, and its width field follows the renderer through the field's `requires`: it is disabled and set back to one pixel while the renderer is not `canvas`. `requires` is a member of every settings field and is carried out by [SettingsDialog.vue](src/app/settings/SettingsDialog.vue).

---

## What `createEpicurrentsApp` owns at the document level

[src/setups/index.ts](src/setups/index.ts) is the entry every consumer goes through, which makes it the place for the two things that are properties of the document rather than of any one host.

**One application per document.** `window.__EPICURRENTS__` holds a single `APP`, `EVENT_BUS` and `RUNTIME`, so a second instance overwrites all three: the first application's services keep running against a runtime nothing can reach, its memory manager keeps a worker and a shared buffer the size of `signalCacheMaxSize`, and nothing releases either until the document goes away. The factory therefore returns the existing application when one is already there, warns, and does not revisit its configuration — settings are applied before launch and the interface has already loaded its modules against them, so merging a second config would leave `SETUP` claiming values the running application never received. A host that needs a differently configured application needs a new document. A host embedding the viewer in a single-page application has to expect this: a route change that unmounts the container and later mounts a new one gets the old application back, attached to a container that no longer exists, so it should reload the document instead (the platform's viewer view does).

**The unload guard.** The factory installs the `beforeunload` handler that asks `unloadNeedsConfirmation` on the core application, which covers closing the tab, reloading, and navigating the document away — the standalone viewer's only exits. It answers true while anything is open in the viewer, not only when annotations have been edited, because relocating a long recording and navigating back to the same position is the expensive part of an interrupted session. So a viewer with a recording open prompts on the way out, by design. The prompt wording is the browser's and cannot be set. In-app navigation never unloads the document and is the host's to intercept; core's side of this, including the `allowUnload` waiver a programmatic reload needs, is documented under "Leaving the document" in the core package's AGENTS.md.

---

## Adding icons to the interface

Every icon used in `src/` requires **three edits** to [src/app/icons.ts](src/app/icons.ts):
1. An SVG `import` from `@material-symbols/svg-400/outlined/`.
2. An entry in the `ICON_SVGS` lookup table.
3. An entry in `FA_TO_MATERIAL` mapping the FA kebab-case caller name to the Material snake_case name (only when they differ).

All three must be in alphabetical order within their respective blocks. Missing any one of them causes the icon to silently render nothing at runtime — there is no build-time or type-level check that catches an omission.

---

## Interface internals — DefaultInterface, store, rendering

### `DefaultInterface` (entry point)

Source: [src/DefaultInterface.ts](src/DefaultInterface.ts)

`DefaultInterface` is the `InterfaceModule` implementation that creates the Vue app, wires it to the core runtime, and manages lifecycle.

**Constructor sequence:**
1. Finds `#epicurrents<containerId>` container in the DOM
2. Optionally creates a **Shadow DOM** (`config.embedded = true`) to isolate styles from the host page; otherwise removes foreign page stylesheets
3. `createApp(VueApp)` → installs `EpicurrentsPlugin`, i18n, Vuex store, WebAwesome `v-property` directive
4. **Pyodide wiring**: listens on the `before` phase of the `set-active-resource` event bus event, so a resource is wired on its first activation and once only ([src/epicurrents/biosignalWiring.ts](src/epicurrents/biosignalWiring.ts)); a dataset listing hundreds of recordings would otherwise boot the interpreter for recordings nobody opens. The same resource arrives both as the object itself and as a Vue reactive proxy of it, so it is recognised by `toRaw`, and it counts as wired only once its dependencies were added, so one activated before the service is registered is wired on a later activation. With `usePyodideBiosignal` set it registers the `pyodide-core` and `pyodide-biosignal` dependencies on a `BiosignalResource` and loads the `biosignal` script. The `before` phase adds the dependencies ahead of the activation, so the view never sees the resource ready and unwired. Pyodide-side input arrays are refreshed lazily on demand from inside `biosignal_get_signals` / `biosignal_refresh_channels` — there is no per-`signalCacheStatus` push step
5. **Store subscriptions**: `load-study-folder` and `load-study-url` mutations delegate to `epicApp.loadStudy()`
6. **Fullscreen** tracking via `fullscreenchange` events → commits `set-fullscreen` to Vuex
7. Calls `loadModules(config.activeModules || [])` → for each module: fetches optional JSON config, calls `store.addModule()`. Resolves `awaitReady()` promise when all done
8. **Mounts Vue app** after `awaitReady()` + WebAwesome `allDefined()` both resolve (avoids fouc from unregistered web components)

### Vuex Store ([src/store/index.ts](src/store/index.ts))

**Key design**: The Vuex state **is** the `RuntimeStateManager` instance (the same object). No copying — the store holds a direct reference to the core runtime. This means Vue reactivity and the core runtime state are the same object, but the sharing is one-directional: core's own writes never reach the reactive proxy ([Core runtime mutations do not trigger Vue reactivity](#core-runtime-mutations-do-not-trigger-vue-reactivity)).

Interface-specific properties are added directly to `runtime.APP` via `Object.assign`:
- `activeScope`, `activeModality`, `componentStyles`, `containerId`, `plots` (Map of BiosignalPlot), `settingsOpen`, `shadowRoot`, `showOverlay`, `uiComponentVisible`, `view`

**Getters:**
| Getter | Returns |
|---|---|
| `getBiosignalPlot` | Answers the plot of the renderer asked for, or of the active resource's module when none is named, creating it on first call and keeping it in `APP.plots` |
| `getResourceViewer` | Returns `resourceMod.getViewerComponent` for the active resource's modality |
| `getResourceControls` | Same pattern for controls component |
| `getResourceFooter` | Same pattern for footer component |

**Module registration** (`addModule()`): injects the module's `actions` and `mutations` into the live Vuex store via `hotUpdate()`. This is how EEG/EMG/etc. module actions become available in the store without knowing about them at store construction time.

**Local settings persistence** (`loadLocalSettings()`): reads `sessionStorage` / `localStorage` key `'epicurrents'`, applies only fields declared in module `_userDefinable` with correct constructor type. Session storage wins over local storage (allows per-tab settings isolation).

### `App.vue` (root component)

**CSS grid layout:**
```
top: menubar (calc(1.5rem + 1px) tall)
bottom: [dataset-navigator split-panel | interface-view]
```

**Interface views** — every view in `applicationViews` is registered; `config.activeViews` is declared and read nowhere, so it gates nothing:
- `default-interface` — always present
- `biosignal-interface`, `media-interface`, `radiology-interface` — async components, each loaded on its first render; the radiology one stays mounted and hidden once rendered, so its frame keeps its page across view switches

**Browser check**: requires `window.chrome` (Chromium-only API). Shows an error page with a bypass link (`?override`) on other browsers.

**Callout (toast) system**: floating `wa-callout` elements, fade out after 5s, removed at 10s.

**Dialogs** tracked in `reactive(dialogs)`: connector, dataset, export, url, settings, reload, log, instructions.

**Hotkeys and the key guard**: App and the modules listen for hotkeys on `window`. [util/key-guard.ts](src/util/key-guard.ts), installed by App on mount, stops a key event at the document when it belongs to a control: a field that takes typing (native, or `wa-input`, `wa-textarea` or `wa-combobox`), a native select, an open `wa-select`, `wa-dropdown` or `wa-dialog`, or an element marked `data-owns-keys`. Escape always passes, so whatever closes on Escape still does. A component therefore never stops key events to keep them from the hotkeys. A composite control whose buttons or tabs must keep their keys gets `data-owns-keys`, as the annotation editor does. A value lists the keys owned and leaves every other to the hotkeys, as the annotation sidebar's tab group does with its navigation keys, so a hotkey such as the one closing the sidebar works while focus is inside it. A hotkey listener registered in the capture phase on `window`, which runs before the guard, checks `keyEventOwnedByControl` itself.

**Export**: [SignalExportDialog.vue](src/app/overlays/SignalExportDialog.vue) serves both a registered study exporter (the file menu's export entries, which download the result) and a core `SignalExportTarget` (which receives it through its `submit`). It builds a `SignalExportSelection` from a range, a channel table and an output rate, checks it with core's `checkExportSelection` and hands it to the exporter's `exportActiveResource`. A target's constraints pre-fill and lock what they fix: a channel template becomes one row per required label with a source picked from the recording, suggested by `suggestExportSource`, and a list of durations becomes the choice of length. The file menu's "Send recording to" section lists the registered targets and is rebuilt on the core event `signal-export-targets-changed`, since a host may register them after the menu exists. Each entry is enabled only while `getSignalExportTargets` offers the target for the active recording and an exporter writes its format. The dialog resolves the target through `getSignalExportTargets` again at send time. A target's file and its sidecar are de-identified unless the target's options turn that off, and the dialog warns when a target takes an identified sidecar. The constraints' `forbiddenMetadataKeys` are always passed to the exporter as `removeMetadataKeys`, merged with any the target's own options name, so a target's options cannot switch the removal off. A target's `toggle` is a switch at the top of the dialog: core's `exportTargetMode` gives the constraints, options and `submit` of the state it is in, and changing it resets the choices the constraints fix. The range and rate fields are bound with `v-property` corrections, which hold a committed value to what the selection allows and give it back to the field.

**Plot context menu**: [ContextMenu.vue](src/app/views/biosignal/overlays/ContextMenu.vue) builds its items when it mounts, so a viewer closes an open menu before opening another. After its own items it lists the core `ContextMenuAction`s registered for the menu's target, behind a divider, through [hostActions.ts](src/app/views/biosignal/hostActions.ts). An item for one carries the action `host:<name>`, and choosing it closes the menu before the action runs. An action that throws, or whose `isAvailable` throws, is logged and the rest of the menu keeps working. A locked event opens in the annotation editor on a double click like any other, and the editor shows it read-only, focusing the panel itself since every field is disabled. Read-only, the editor and the finding picker leave out every control that would change the event (save, browse, stamp, the properties expander, the suggestions), and the picker shows nothing for an event without a finding.

**Loading state**: a view may hold an active resource that has not loaded yet, since a listed study loads on its first activation ("Listed studies and loading in place" in core's AGENTS.md). The biosignal and media views put each modality viewer behind [ResourceGate.vue](src/app/views/ResourceGate.vue), which mounts it only once the resource reports `isReady` and shows one loading state until then, the resource's `errorReason` if the load fails, or a plain notice with nothing in progress for a resource that has been destroyed. A resource removes its listeners before it enters `destroyed`, so the gate learns of a destruction when it next reads the resource and not as it happens. The footers' trails are under the same limit, and core's `destroy` also clears the resource's `activeChildResource` without a property change: a trail or a view that follows the open child of a destroyed parent lets go of it on its next check, at a store mutation or a core dataset event, not at the destruction. A viewer therefore never reads a recording with no channels, service or cache, and a resource that falls back to not ready, waiting on a dependency added at activation, takes its viewer down until it is ready again. The controls and the footer are not gated. In the navigator, [NavigatorEntry.vue](src/app/navigator/NavigatorEntry.vue) lists a dataset member with its `childResources` under it: they are shown when the member is opened and while it is active, hidden when it stops being active, and the member's disclosure row shows or hides them in between. [DatasetNavigator.vue](src/app/navigator/DatasetNavigator.vue) mounts only the rows within reach of the viewport, between two spacers sized from the rows' measured heights, or estimated ones until a row has been laid out ([rows.ts](src/app/navigator/rows.ts)). An entry is therefore unmounted whenever its member scrolls out of view, so whether its children are shown is kept by the navigator, one state per member, and not by the entry. [NavigatorItem.vue](src/app/navigator/NavigatorItem.vue) marks an item while its resource is the one shown, the active child of its parent or a member with no child open, and a member whose children are hidden marks its shown child in its place. An item's properties lead with the short name of the module registered for its modality, so a resource does not list its own modality among its main properties. It keeps a listed resource selectable and named from listing until it is ready, since its view shows the loading state, and a resource read from a file selectable once it is ready.

**A failed load**: core's runtime deactivates a dataset member that enters `error`, and `retryLoad` loads it again ("Listed studies and loading in place" in core's AGENTS.md). The interface's part is in three places. The store follows every resource it activates or opens (`followFailure` in [actions.ts](src/store/actions.ts)): when one fails while shown, it commits `set-active-resource` with null for a member, since the views follow the store's mutation and not core's event, and raises one `display-callout` naming the resource and its reason, which App shows as a toast or hands to the host's `announce`. Whether the resource was shown is read in the `before` phase of the state change, ahead of the runtime's deactivation, so a failure nobody was looking at raises nothing. A child has no activation in core, so the store closes a failed one itself: it clears the parent's `activeChildResource`, which steps back to the parent, and commits the mutation for the views. The navigator row of a failed resource keeps its name, shows the reason as its properties line in the error colour and carries a retry control; the row stays selectable while `canRetryLoad` holds, and clicking it or the control dispatches the ordinary activation, which is the retry: the runtime retries a member, and `set-active-child-resource` calls `retryLoad` on a child. An `ErrorResource` has nothing to retry and stays unselectable. The gate's failed state is what a resource still shown in `error` gets, with a "Try again" button where it can be retried; it follows the resource's state, so it shows the loading state as a retry starts. The reason is the one carrier of what the user is told: a module puts its whole user-readable message there, a hint about the likely cause included, as the EEG and ACC recordings do when signal caching fails, and logs the failure without `announce`. A `Log.error` with `announce` on a path that ends in `error` is heard beside the store's callout, as a second toast for one failure, so `announce` is for a failure that leaves the resource out of `error`. Reasons are rendered through `$t` with the English text as the key, in the callout, the gate and the navigator row alike.

**File loading**: hidden `<input type="file">` elements triggered programmatically. Falls back to `window.showOpenFilePicker()` if available (shows native OS picker with MIME/extension filter). All file loading goes through `$store.dispatch('load-study-url', ...)` or `load-study-folder`.

**Native buttons**: WebAwesome's `native.css`, loaded with its stylesheet, gives every plain `<button>` the height of a form control and centres its content. A plain button used as a list row or a chip therefore sets `height: auto; min-height: 0` itself. In a flex column with a capped height the fixed height only shows while the list is short, since a full list squeezes its rows, which makes the cause hard to spot.

**Theme**: CSS custom properties (`--epicv-background`, `--epicv-text-main`, etc.) under `.epicv-dark-theme` and `.epicv-light-theme`. WebAwesome components get matching `wa-dark` / `wa-light` class. The tokens are set on the element carrying the class and reach its descendants by inheritance, never with a descendant selector: `themeClass(theme)` in [src/app/appContextClass.ts](src/app/appContextClass.ts) then gives a subtree the other theme inside the application root, as a side pane does, where a `.epicv-light-theme *` rule later in the sheet would win at equal specificity inside the dark subtree. The theme follows the view (`defaultTheme`, or the view's chosen `theme`). A view switch that changes it crossfades the page through the View Transitions API in `switchView` ([src/store/actions.ts](src/store/actions.ts)): the browser fades one image of the old page into the live new one, so every component, shadow root and framed page changes at one pace, where transitioning each element's colours runs at a different pace per component and per Web Awesome part. The fade is set with the Web Animations API on the `::view-transition-old(root)` / `::view-transition-new(root)` pseudo-elements, which live on the document, outside the shadow root the interface's styles go to. `THEME_CROSSFADE_MS` is its length; without the API the switch is instant.

### Component hierarchy (EEG modality)

```
App.vue
  ├── AppMenubar
  ├── DatasetNavigator (resizable panel, left)
  └── default-interface / biosignal-interface
        └── ResourceGate (loading state until the recording is ready)
              └── EegViewer.vue (manages layout and state)
              ├── PlotYAxis (channel labels column)
              ├── TimescaleGrid (horizontal time markers)
              ├── EegPlot.vue (WebGL canvas → primary rendering)
              ├── AnnotationLabels (event markers overlay)
              ├── VerticalCursors (time cursor overlays)
              ├── ContextMenu (right-click actions)
              ├── AnnotationEditor
              │     └── FindingPicker (the `codes` slot: HED-SCORE findings)
              ├── EegAnalysisTools (PSD, topomap windows)
              ├── AnnotationSidebar (right panel)
              ├── MontageGroupsSidebar (right panel, in place of the annotations)
              └── EegNavigator (overview strip at bottom)
```

### `EegViewer.vue` (state + layout orchestration)

- Two nested `SplitPanelView` panels:
  - **Outer** (vertical split): signal area (top, ~80%) + navigator strip (bottom)
  - **Inner** (horizontal split): plot+overlays (left) + the sidebar `eeg.open-sidebar` names (right): `annotations`, or `montage-groups`, which lists the active montage's channel groups with a switch per group and side. That sidebar reads `BiosignalMontage.groups` and re-reads it on the montage's `groups` change and on `activeMontage`, since core-owned state does not notify the template
- Tracks: `visibleRange`, `viewRange`, `secPerPage`, `pxPerSecond`, `plotDimensions`
- `useEegContext(store)` provides reactive access to `RESOURCE`, `SETTINGS`, `MONTAGE` from the EEG module's Vuex context
- The analysis tools (`EegAnalysisTools`), opened on signal selection (right-click drag), and the report are shown in a `DetachedWindow` (see [The detachable window](#the-detachable-window))

### `EegPlot.vue` — Signal → WebGL rendering

Source: [src/app/modules/eeg/components/EegPlot.vue](src/app/modules/eeg/components/EegPlot.vue)

**Signal data flow:**
1. `mounted()` hooks `RESOURCE.onPropertyChange('signalCacheStatus', checkCacheState)` to know when data is ready
2. Once `viewDataAvailable = true`, calls `drawPlot()`:
   - Gets the plot via `$store.getters.getBiosignalPlot(modulePlotRenderer(this.SETTINGS))` (one shared instance per renderer)
   - Sets `pxPerSensRefUnit = screenPPI / 2.54` (px per cm, for μV/cm sensitivity display)
   - Calls `signalPlot.addTo(this.plot)` to mount canvas
3. `addTraces()`: iterates `RESOURCE.activeMontage.channels` (or raw channels), creates one `PlotTrace` per visible channel with color (laterality-aware: L=sin, R=dex, Z=mid), sensitivity, polarity, scale, baseline offset. Calls `signalPlot.addChannel(trace)`.
4. `updateTraces()`:
   - Calls `RESOURCE.getAllSignals([viewStart, viewStart + viewRange])`
   - Iterates signal response, calls `line.setData(response.signals[i].data)` per trace
   - Sets `newSignalData = true`
5. **Animation loop**: `requestAnimationFrame(newFrame)` — on each frame, if `newSignalData`, calls `signalPlot.update()` (uploads data to GPU, draws), sets `newSignalData = false`

**Property change triggers for re-render**: `RESOURCE.onPropertyChange(['filters', 'channels', 'sensitivity', 'viewStart'], updateTraces)`

**Downsampling**: if `samplingRate >= 2 × downsampleLimit × 2`, `downSampleFactor = floor(samplingRate / downsampleLimit)`. Only one sample per `downSampleFactor` samples becomes a vertex.

**Downsampling to pixels**: where the module setting `downsampleToPixels` is on, `addTraces()` hands each `PlotTrace` the device pixels across the plot (`traceColumnsFor`) and a factor of 1 in place of `downSampleFactor`. A trace with more than two datapoints per column then holds two vertices per column, the lowest and the highest value on it in the order they occur, so a peak narrower than a pixel is still drawn. The vertices stay evenly spaced over the width, which keeps a vertex index a time: `pointsPerSecond` on the trace is the conversion, and colour segments and `drawSpan` work as on an unreduced trace. Such a trace keeps the datapoints it was given, and `getData()` answers those, never the vertices. Read signal values through `getData()` and never from `xy`.

### `WebGlPlot.ts` — WebGL line renderer

Source: [src/components/plots/biosignal/WebGlPlot.ts](src/components/plots/biosignal/WebGlPlot.ts)

Custom implementation (inspired by [webgl-plot](https://github.com/danchitnis/webgl-plot)).

**Shaders:**
```glsl
// Vertex:
attribute vec2 coordinates;
uniform mat2 uScale;  // [1,0, 0,ampScale*polarity]
uniform vec2 uOffset; // [0, baseline*2-1]
void main() { gl_Position = vec4(uScale*coordinates + uOffset, 0.0, 1.0); }

// Fragment:
uniform highp vec4 uColor;
void main() { gl_FragColor = uColor; }
```

**Per-trace draw** (`_updateLines()`):
- `ampScale = 2 × 10^scale / (heightInSensRefUnits × sensitivity)` — maps physical amplitude to NDC
- `uOffset.y = baseline * 2 - 1` — positions channel vertically (NDC: -1 = bottom, 1 = top)
- `gl.bufferData(ARRAY_BUFFER, line.xy, STREAM_DRAW)` — uploads interleaved [x, y] pairs
- `gl.drawArrays(LINE_STRIP, first, count)` — one call per run of vertices in one colour

The scale and offset come from `traceVerticalTransform` and the runs from `traceDrawSpans`, both in [util/trace-geometry.ts](src/util/trace-geometry.ts). Both plots call them, so a change to where a value lands or to how colour segments and the draw span cut a trace is made there and holds for both.

**Blend mode**: `SRC_COLOR × DST_COLOR` (multiply) — overlapping traces from different channels darken each other naturally.

### `CanvasPlot.ts` — 2D canvas line renderer

Source: [src/components/plots/biosignal/CanvasPlot.ts](src/components/plots/biosignal/CanvasPlot.ts)

Draws the traces a `WebGlPlot` draws, from the same clip-space points: `_updateLines()` clears the canvas, maps each point to a pixel and strokes one path per run of `traceDrawSpans`. It differs from the WebGL plot in four ways:

- **Line width**: `lineWidth` is the trace's `width` in CSS pixels, which WebGL ignores.
- **Pixel density**: the backing store is the canvas's CSS size times `devicePixelRatio`. `pxPerSensRefUnit` stays in CSS pixels, so `heightInSensRefUnits` divides the backing height by the ratio.
- **Blending**: strokes are drawn over each other with their alpha, not multiplied. A trace with an opacity below one is stroked at that opacity, first.
- **Smoothing**: a 2D context smooths every stroke, so `antialias` is recorded in `configParams` and changes nothing.

Giving a canvas a size erases it, so `resetViewport()`, `resetWidth()` and `recreate()` draw the traces again.

**Trace x-geometry is TIME-based, and must stay that way.** `PlotTrace.initData` positions each datapoint at its offset from the view start as a fraction of the view duration:

```ts
clipSpaceStep = 2*(downsampleFactor/samplingRate)/viewRange   // one sample period as a share of the view
```

Normalising over the datapoint count instead (`2/length`) is *equivalent* only when the points exactly span the view, and the residual is one sample period — 0.04 % of the width at 256 Hz over a 10 s view (invisible), but **10 % at 1 Hz**. A recording that mixes 256 Hz EEG with 1 Hz aEEG/CFM trends in one plot makes the low-rate case real: with count-normalisation a 1 Hz trend pins its last point at a fixed fraction of the width and *stretches* as the view widens, instead of gaining a sample. The trace falls back to count-normalisation when `viewRange` is not passed — `EmgPlot` / `NcsPlot` / `AccPlot` still do this, which is harmless only because their channels are uniformly high-rate. Pass `viewRange` if a low-rate channel can ever appear in those plots.

Three invariants ride along:

- **Allocate `ceil(viewRange*rate/downsampleFactor) + 1` points**, not `floor(...)`. A range `[t, t+d]` contains up to `floor(d*rate)+1` samples; rounding down silently truncates the last in-range sample. The `+1` holds the datapoint past the view edge — `initData` gives it its true x (> 1) and WebGL clips it, which is what lets a line reach the right edge.
- **`pointCount`, not `length`, is what gets drawn.** `setData` records how many datapoints actually hold data; `_updateLines` / `_drawSegmentedLine` draw only those. Drawing `length` would trail a filler line from the last real sample whenever the data is short (recording end, partial cache).
- **`drawSpan` narrows what is drawn without touching the data.** A trace drawn in one colour draws only the vertices `[first, end)` of its span, clamped to `pointCount`; null draws them all. It is how the EMG cascade draws a row in as playback reaches it ([src/app/modules/emg/sweep.ts](src/app/modules/emg/sweep.ts)): a frame changes a span, not a buffer, so a sweep costs no data copy. `_drawSegmentedLine` ignores it, so colour segments and a span do not combine.

`EegPlot.edgePadding()` requests **one** sample period of the *slowest visible* channel past the view end. A half-open view holds no datapoint at its end, so reading one beyond it is what lets a line reach the right edge — legitimate renderer lookahead, not a workaround. The trace's own `ceil(...)+1` allocation drops the surplus, so it costs nothing. It is a method, not a computed — the visible channel set changes with the active montage, and `RESOURCE.channels` is not reliably reactive, so a computed would cache a stale value.

One period is only sufficient because `GenericSignalReader.getSignals` (in `@epicurrents/core`) returns `ceil(duration*samplingRate)` datapoints. It historically returned `Math.round(...)`, which drops the last datapoint whenever the range doesn't land on a sample boundary; with rounding, one period of lookahead leaves a gap at roughly half of all view widths.

**`getSignals` count contract.** On the core side, the response allocation and the slice taken from the cache are derived from the *same* datapoint count, and must stay that way. Sizing them independently lets them disagree by a datapoint: a short slice leaves a zero datapoint at the end of the signal, a long one overruns the array and `set` throws. The renderer depends on this; the contract is pinned by the `getSignals datapoint count` test in the core package — including the 256 Hz case, which must stay unchanged.

**A read can come back empty because another component asked.** The biosignal service keeps one `get-signals` read in flight and one waiting, and answers a waiting read it displaces with `null` — whichever component made it, so the navigator's whole-recording read displaces the plot's view read and the other way round. A consumer that treats `null` as "nothing to draw" keeps whatever its traces held, which on a fresh trace is nothing at all, and nothing redraws it unless something else changes. Ask again while the view is still the one the read was for, a bounded number of times, and drop a response for a view that has moved on; `EmgPlot.retryRead` and `isCurrentView` are the shape.

**Known residual at low rates.** `getSignals` returns a bare array per channel whose sample *k* is implied to sit at `range[0] + k/samplingRate`, but the underlying samples are only aligned to the recording, not to an arbitrary range start — the reader slices from `round((rangeStart - cacheStart)*rate)`. The presented times are therefore off by up to half a sample period: negligible at 256 Hz (2 ms), but up to half a second for a 1 Hz trend, which can make it appear to shift against the EEG while scrolling. The renderer and the serving layer agree on the contract, so nothing is internally inconsistent; fixing it means carrying an explicit sample phase (or absolute start time) per signal through the response — one `start` per part cannot express it, because each channel has its own phase at its own rate.

**`heightInSensRefUnits`**: when set, computes `pxPerSensRefUnit = canvasHeight / value`. When sensitivity reference unit is cm, this produces correct μV/cm amplitude display.

**Canvas**: positioned `absolute` within the plot `div`, pointer-events disabled (pointer handling is on the overlay div above it).

### Signal data end-to-end summary

```
viewStart changes (user navigates)
  → EegPlot.updateTraces()
    → RESOURCE.getAllSignals([start, end])
      → EegRecording → activeMontage.getAllSignals()
        → MontageService.getSignals() [commission to MontageWorker]
          → MontageWorker/MontageProcessor: derivation + filters → Float32Array[]
            ← back to main thread via postMessage
      ← getAllSignals() resolves with { signals: Float32Array[] }
    → line.setData(signals[i].data) for each PlotTrace
    → newSignalData = true
  → requestAnimationFrame → signalPlot.update()
    → gl.bufferData(xy) + gl.drawArrays(LINE_STRIP)
```

---

## Plugin, store vocabulary, settings, and module system

### `EpicurrentsPlugin`

Source: [src/epicurrents/EpicurrentsPlugin.ts](src/epicurrents/EpicurrentsPlugin.ts)

Minimal Vue plugin. `install(app, options)` registers five globals via both `app.provide()` (Composition API) and `app.config.globalProperties` (Options API):

| Key | Value |
|---|---|
| `$config` | `window.__EPICURRENTS__.SETUP` — the startup configuration object |
| `$epicurrents` | The `EpicurrentsApp` instance |
| `$interface` | The `InterfaceModule` (the `DefaultInterface` instance) |
| `$eventBus` | `epicApp.eventBus` — the core typed event bus |
| `$runtime` | `epicApp.runtime` — the `RuntimeStateManager` |

Any component can then use `inject('$runtime')` or `this.$runtime` to reach the core runtime directly, without going through Vuex.

### Store actions vocabulary

Source: [src/store/actions.ts](src/store/actions.ts)

Actions split into two behavioral categories:

**Broadcast-only actions** — do nothing themselves, exist so components can `subscribeAction` on them:
- `display-callout`, `display-viewer`, `load-dataset-progress`, `overlay-clicked`, `pointer-left-app`, `redo-action`, `undo-action`, `toggle-dialog`, `create-dataset`

**State-mutating actions** — validate, then commit a mutation:
- `set-active-child-resource`: opens a child resource, `{ child, parent }`, or closes the open one with `child: null`. The child has to be one of the parent's `childResources`. It becomes the parent's `activeChildResource`, a listed child starts loading in place, and the parent is then activated as `set-active-resource` activates a resource, so the view follows the child's modality while the parent stays active and set up behind it, and closing the child shows the parent without loading anything. It refuses, before anything changes, a parent that is destroyed or not in the active dataset and a child whose modality has no module or view. The parent is usually active already, and then the `set-active-resource` mutation is committed but core's `set-active-resource` event does not fire, since the runtime has nothing to activate. A component that follows that event therefore hears nothing of a child opening, changing or closing: the biosignal and media views key their controls and footer on the shown child ([shownResourceKey.ts](src/app/views/shownResourceKey.ts)) so they are mounted again for it, and anything else that has to follow the shown resource subscribes to the store mutation. Every way into or out of a child goes through it: the navigator, the footers' trails, the radiology way back and the tab viewer's subcontexts.
- `set-active-resource`: key action. It shows the resource itself, so it clears an active child the resource has, and closing with `null` clears the open child of the member being closed. A listed resource is activated as it is, and core loads it in place on that activation. It first resolves the view required by the modality of the resource, or of its active child (`INTERFACE.modules.get(modality)?.settings?.compatibleView`), and refuses the request with nothing changed if there is none. Then it awaits `disableAllOtherResources()`, which deactivates all other resources and, if the memory manager is in use, waits for `awaitDeactivation()` of every other resource in the dataset, including one an earlier request deactivated, to avoid SAB race conditions. Then it switches the view and commits `SET_ACTIVE_RESOURCE`. After each wait the request is dropped if a later one was made or another dataset became active, so the latest request is the one shown. The dispatch resolves once the request has run its course, deactivation included: true if it went through, false if it was refused, dropped or failed, and it never rejects, so a caller that has to act after a close awaits it. `set-active-child-resource` resolves the same way, with the outcome of activating the parent.
- `set-view`: looks up the view in `applicationViews` map and switches through `switchView`, which commits `SET_VIEW`, applies the view's component visibility (e.g. the radiology view hides the navigator) and puts back what the departing view had set and this one leaves alone. What each component had before the view set it is kept in the store, in `APP.visibilityBeforeView`, and a component the user sets while the view is active is dropped from it, so the user's choice outlasts the view. `set-active-resource` switches through the same helper, so a view entered by opening a resource applies its defaults too, and leaving it restores the user's choice.
- `toggle-ui-component` / `set-ui-component-visible`: guard against unknown component names before committing.
- `toggle-fullscreen`: uses browser fullscreen API directly.
- `set-settings-value`, `add-dataset`, `set-active-dataset`, etc.: thin wrappers.

**Promise-bridge actions** — `load-study-url`, `load-study-folder`, `load-study-file`:
```ts
let resolve, reject
const promise = new Promise((res, rej) => { resolve = res; reject = rej })
commit(LOAD_STUDY_URL, { study: payload, promise: { resolve, reject } })
return promise
```
The commit is broadcast-only. `DefaultInterface` subscribes to it and calls `epicApp.loadStudy()`, resolving the promise when done. This decouples the store from knowing about the Epicurrents API.

### Store mutations vocabulary

Source: [src/store/mutations.ts](src/store/mutations.ts)

**Broadcast-only mutations** — body is `null`, exist only as subscription trigger points:
- `add-styles`, `load-dataset-folder`, `load-study-file`, `load-study-folder`, `load-study-url`

**State mutations** — directly modify `state.APP.*` or delegate to `RuntimeStateManager`:

| Mutation | What it does |
|---|---|
| `set-active-resource` | Calls `state.setActiveResource(payload)` on the runtime unless the resource is already active; sets `APP.activeModality` to the modality of the resource or of its active child |
| `set-settings-value` | Tries `INTERFACE.setFieldValue()` first, then `state.setSettingsValue()`. If changed and user-definable, persists to `sessionStorage` (and `localStorage` if it already exists) |
| `accept-disclaimer` | Sets `INTERFACE.app.disclaimerAccepted = Date.now()` and saves to storage |
| `toggle-expand-viewer` | Mutates `INTERFACE.app.isExpanded`, then calls `INTERFACE.onPropertyUpdate()` to fire registered property change handlers (necessary because INTERFACE is not reactive) |
| `set-active-dataset` | Delegates to `state.setActiveDataset(payload)` on the runtime |
| `add-connector` / `remove-connector` | Delegates to `state.addConnector()` / `state.removeConnector()` |
| `set-view` | `state.APP.view = payload` |
| `set-ui-component-visible` | Sets `APP.uiComponentVisible[component]` and drops the component from `APP.visibilityBeforeView` |
| `set-visibility-before-view` | Replaces `APP.visibilityBeforeView`; committed by a view switch after it has set the components |
| `set-fullscreen` | `state.APP.isFullscreen = payload` |

**Key insight on `set-settings-value`**: Interface settings (`INTERFACE`) take priority over core runtime settings. The mutation calls `INTERFACE.setFieldValue()` first — if the field exists there, it's set and the core runtime is never touched. This lets the interface layer shadow/override any core setting without conflict.

### Module properties — the two owners behind one setter

Source: [src/config/properties.ts](src/config/properties.ts), each module's `index.ts`

A module's UI state has two owners. Properties of the **resource** — `sensitivity`, `timebase`, the filters, `active-montage` — belong to the core module and reach the resource through `StateManager.setModulePropertyValue`. Properties of the **interface** — which sidebar is open, whether the trend strip is shown — live on the interface module's `runtime` object, which is a plain object rather than an asset.

Each module declares the interface-side properties it owns, keyed by the kebab-case name callers address them with, mapped onto the camel-case runtime field behind it:

```ts
export const properties: ModulePropertyRegistry = {
    'trend-visible': { field: 'trendVisible', type: 'Boolean' },
    'open-sidebar': { field: 'openSidebar', type: 'String?' },
}
```

`type` is a constructor name, `'?'`-suffixed when `null` is also accepted — the notation worker commissions use. `createPropertySetter` builds the setter from the registry: it validates, assigns, and dispatches `property-change:<module>.<property>` on the shared bus under the interface scope. **Every write goes through it**, including toggles and any assignment made during configuration or a lifecycle hook; assigning the runtime field directly announces nothing and is the bug this replaced.

`AppStore.addModule` chains the two owners behind the module's setter: the module answers for its own registry and reports whether the name was its own, and anything it does not claim goes to the core module. A name neither owner claims still reaches the core module's if-chain and is absorbed there without a word.

**Reading and watching** go through the context, by the same name and with the same teardown as a settings field:

```ts
this.addPropertyChangeHandler(`${this.SCOPE}.trend-visible`, this.trendVisibleChanged)
const visible = this.getFieldValue(`${this.SCOPE}.trend-visible`)
```

`addPropertyChangeHandler` resolves a module property first, then the interface settings tree, then the core one; resolution is by the qualified `<module>.<property>` name, which is unique across owners in a way a bare name is not. Handlers either take no arguments or declare `SettingsValue` exactly — a narrower `(newValue?: boolean)` is rejected, because the registry is keyed by path string and knows nothing of the type behind any one path. Every existing handler takes none and reads the current value through `getFieldValue`. Menu items and toolbar controls name a property in their `reloadOn` list with the `property:` scope, alongside `settings:`.

Do **not** observe a module property by subscribing to the action that sets it. The property announces itself, so one handler covers every route to the value: `eeg.set-trend-visible` and `eeg.toggle-trend-visible` both land as one `trend-visible` change.

### Settings persistence and the `source` flag

Source: [src/store/userSettings.ts](src/store/userSettings.ts), `AppStore.loadLocalSettings` / `loadUserSettings` / `applySettingsMap`

User-definable settings are persisted in up to two places. The **device copy** always exists: `sessionStorage` under the key `epicurrents`, mirrored into `localStorage` when an entry is already there, written from the `set-settings-value` mutation. The **account copy** exists only when the host sets `app.userSettingsBackend`; it is read once at startup and applied over the device copy, and later changes are written back with a one-second debounce. Both are limited to fields the owning module lists in `_userDefinable`, with a matching value constructor.

A write is tagged with where it came from. `setFieldValue` takes an optional `SettingsChangeContext` whose `source` is `'user'` (the default when omitted) or `'system'`, and the tag rides into the dispatched change event. **Anything that writes a change back out must ignore `'system'`.** `applySettingsMap` marks every field it restores that way, because a restore that looked like an edit would be written straight back to the storage it was just read from — harmless for the device copy, actively wrong for an account copy shared across the user's machines.

The two settings trees emit on different scopes, and a listener that wants all settings changes has to subscribe to both: the interface tree dispatches `InterfaceEvents.SETTING_CHANGED` under `EventScopes.INTERFACE`, the core tree `ApplicationEvents.SETTING_CHANGED` under `EventScopes.APPLICATION`. Both carry the dotted field path, the new and old values, and `source`.

The account mirror is deliberately quiet: every failure is logged and dropped, both requests carry a timeout so an unreachable backend cannot stall startup, and nothing is written before a read has succeeded — a write replaces the stored map wholesale, so writing from a picture that was never populated would erase the user's settings elsewhere.

### `INTERFACE` singleton and settings system

Source: [src/config/index.ts](src/config/index.ts)

`INTERFACE` is a **module-level singleton object** (not reactive, not in Vuex state). It runs in parallel with the core `SETTINGS` object and holds interface-specific settings. It has its own property change handler registry (`_PropertyChangeHandlers[]`) — separate from the core `scoped-event-bus` system.

**`INTERFACE.setFieldValue(field, value)`**: dotted path traversal (e.g. `'eeg.sensitivity'` → looks up `eeg` module settings → `sensitivity` field). Auto-converts hex/rgba strings to settings color objects. Validates constructor type match before writing. Calls `INTERFACE.onPropertyUpdate()` on success.

**`applicationViews`**: `Map<string, ApplicationView>` with keys `'biosignal'`, `'default'`, `'media'`, `'radiology'`. Populated from per-view config files. Used by `set-active-resource` to switch to the correct view for a modality.

### `useContext(store, context)` — the universal composable

Every component in the interface calls a variant of this. It returns:

```ts
{
    ID: string,          // Unique per-call ID for event subscription tracking
    RUNTIME: StateManager,
    PYODIDE: { service: PythonInterpreterService | null, usesMemoryManager: boolean },
    SCOPE: string,       // e.g. 'eeg'
    SCHEMAS: ...,        // Module-specific JSON schemas
    SETTINGS: Proxy,     // See below
    addPropertyChangeHandler(field, handler): void,
    getFieldValue(field, depth?): SettingsValue,
    removePropertyChangeHandlers(): void,
    setFieldValue(field, value): boolean,
}
```

**Watching a settings field**: call `addPropertyChangeHandler(field, handler)` with the fully-qualified dotted path, and `removePropertyChangeHandlers()` once in `beforeUnmount`. The handler fires for the named field *and every descendant of it*, so `('eeg.grid', h)` covers `eeg.grid.major.width`. Registration resolves to whichever settings tree declares the field, so a caller never has to know which of the two owns it, and every handler added through one context is keyed on that context's `ID` — the teardown call removes all of them from both trees at once.

Do **not** subscribe to the `set-settings-value` store mutation to observe a settings change. That route sees only the field the mutation carries, has no tree resolution, and needs its own unsubscriber. `addPropertyChangeHandler` is the read side of settings; the `set-settings-value` dispatch remains the write side, because it is what persists user-definable fields to storage.

Handlers currently take no arguments and re-read through `getFieldValue` when they need the value. Taking `(newValue?: SettingsValue, oldValue?: SettingsValue)` also type-checks, since the type parameter of `PropertyChangeHandler<T>` sits on the alias and both settings registries pin it to `SettingsValue`. Narrowing to the type actually behind the path does not: `(newValue?: boolean)` is rejected for `eeg.trends.showStrip` like any other field, because one registry serves every path and nothing ties a path string to a type. Narrow inside the handler instead.

`RESOURCE.onPropertyChange` leaves `T` at its `unknown` default, so a handler that wants the value there casts it. Deriving the property's own type would make the signature generic over `keyof this`, which stops two resource types relating structurally and breaks every subclass that narrows an inherited static.

**`SETTINGS` is a `Proxy`**: reads try interface settings first (`INTERFACE.modules.get(context)?.settings`), then core runtime settings (`store.state.SETTINGS.modules[context]`). Writes go to whichever source declares the field, interface first; a field declared in neither is created on the interface settings. Where both sources carry the same key with plain-object values, the returned value is itself a proxy applying the same two-source resolution, so nested keys can live in either source without one shadowing the other. This shadow pattern means interface settings always override core without needing to copy values.

**Specialised variants:**
- `useAppContext(store)` — context `'app'`, typed to `AppSettings & AppModuleSettings`
- `useBiosignalContext(store)` — context of the active modality, adds typed `RESOURCE: BiosignalResource`
- `useEegContext(store)` — context `'eeg'`, adds typed `RESOURCE: EegResource` and `SETTINGS` typed to `EegModuleSettings & EegInterfaceSettings`

The `ID` field is consumed by `RESOURCE.onPropertyChange(field, handler, ID)` — when a component unmounts it passes `ID` to `removeAllEventListeners(ID)` to clean up all subscriptions at once without tracking individual handlers.

### Instructions dialog

[AppInstructions.vue](src/app/AppInstructions.vue) shows a general tab from [src/app/instructions.ts](src/app/instructions.ts) and one tab for each registered module whose `schemas.instructions.content` has sections. A module keeps its sections in a file beside its configuration, as the [EEG module](src/app/modules/eeg/instructions.ts) does; one with an empty list gets no tab. The content is data rather than markup: a section has paragraphs and items, and an item names an icon, a term, keys or a `hotkey`.

- Name a hotkey through `hotkey`, an entry of the module's `hotkeys` setting, rather than writing its key out, so that the key shown is the one the deployment configured.
- The texts are translation keys looked up under `AppInstructions`, so they cannot carry the characters vue-i18n reads as syntax in a message (`{`, `}`, `@` and `|`) once a locale has an entry for them.
- Update the module's instructions together with a change to its controls, mouse actions or hotkeys. [instructions.test.ts](tests/instructions.test.ts) checks that the icons and hotkeys named exist, not that the descriptions are true.

### Component state is declared in `setup()`, never in `data()`

Components are `defineComponent` objects whose `setup()` creates the local state as `ref`s and returns it together with the context: `return { busy, rows, ...useEegContext(store, SCOPE) }`. `computed`, `watch`, `methods` and the lifecycle hooks stay as component options and read or assign that state through `this`, which unwraps the refs. A component declares no `data()` option, including one with no context to return — such a component gets a `setup()` that returns only its refs.

The rule keeps a component's state in one place, next to the context it is spread beside, rather than split between two declaration styles, and it types the state through `ref<T>()` rather than `as` casts on initial values. State that has to start from settings or props is created in `setup()` with its default and assigned in `beforeMount`, as [EpochStepField.vue](src/app/modules/eeg/trends/EpochStepField.vue) does. A `watch` entry named `data` is a watcher on a prop of that name, not this option, which is worth knowing before searching the tree for stray declarations.

### The finding picker

The annotation editor is shared by every biosignal viewer and knows no coding standard. A viewer that codes annotations fills its `codes` slot, which receives the annotation, the codes being edited, a `setCode(standard, value)` setter, `focusSave()`, which a control calls once a code is chosen so focus moves on to the save button, `stamp()`, which saves and asks the viewer to stamp copies, and `applyToGroup()`, which saves and asks the viewer to give the rest of the annotation's group the same codes, both offered wherever the control's layout puts them; the editor saves the codes with the text and class. Edits left unsaved when the editor closes are kept as one draft in [annotationDraft.ts](src/app/views/biosignal/annotationDraft.ts) and restored when the editor reopens on the same annotation; opening another or saving drops it, so a draft never outlives the next edit. EegViewer puts [FindingPicker.vue](src/app/modules/eeg/components/overlays/FindingPicker.vue) there, writing a short-form HED-SCORE string under `codes.hed`.

What the picker offers is decided in [findings.ts](src/app/modules/eeg/findings.ts), from eeg-module's term index: terms that stand as a code on their own, under nine plain-named groups, narrowed by the host's policy. The policy is a provider the host injects, like the lead fields, and the interface holds no URL for it. Without one the whole schema is offered, which is the case for a local file; a provider resolving `null` hides the picker, and a policy naming another schema release disables it. Matching a branch policy goes through the index's `schemaBranchOf`, because the artifact terms sit under the HED standard's `Property` branch rather than their own root. The picker is a convenience, not a control: the server's validator decides what is stored.

The finding's optional properties, the abbreviations readers search by and the string both are written as live in [findingProperties.ts](src/app/modules/eeg/findingProperties.ts). A bare finding is stored as its tag; one with properties as a single group with the finding first, then the properties and values in their fields' order, then `Sensor-list`, so the string does not depend on the order of clicks and `hedFindingName` still reads the finding from the front. Only the validator's admissible forms are written: tags standing on their own, numbers in numeric placeholders, and canonical electrode labels in the location. A number is exact, a bound, approximate or a range; SCORE has no range tag, so the bounds are written with the HED standard's inclusive comparison tags, one group per bound, and a string using a strict or inequality comparison is not read back, because rewriting it in one of the picker's forms would change what it says. A dominance uses `Greater-than` the same way: `(Left, (Greater-than, Right))`, beside `Asymmetrical`, for a bilateral finding greater on one side, the reader choosing left, right or bilateral and then the balance, and `(Sensor-list/T7, (Greater-than, Sensor-list/…))` for its maximum against the rest of its location, which `Sensor-list` still lists in full. Those labels come from [canonical-electrodes.json](src/app/modules/eeg/canonical-electrodes.json), a copy of the platform's 10-10 table that the `hedscore` plugin's tests pin, because a sensor the platform does not read back as itself is refused. Side and symmetry are tags of the HED standard rather than of SCORE, so the index lacks them; they come from [standard-terms.json](src/app/modules/eeg/standard-terms.json), a copy taken from the plugin's vendored schema that the same tests pin. A number is written in the unit, range and precision the platform declares for its placeholder, from [numeric-domains.json](src/app/modules/eeg/numeric-domains.json), the plugin's table copied and pinned the same way: a value field takes its unit from it, its inputs their limits and step, and a number is rounded and held to it as it is entered, so the picker never writes a reading the validator refuses. A frequency the examine tool measured on a span is kept in [measurements.ts](src/app/views/biosignal/measurements.ts) and filled in, as approximate, when a finding with a frequency is picked for an annotation covering that span. Onset and duration belong to the event and are never written. The critical-care duration category is the length of the whole pattern, which an annotation drawn on one discharge does not show, so it is left to the reader rather than read off the span. A stored string the picker cannot read back is shown as it is with no properties offered, so editing an event never rewrites a code the picker did not write.

A field may name the findings it suits, and is then offered for those, the findings under them and the more general findings above them, which may be any of them: the critical-care fields as the schema's descriptions assign them, the interictal waveform and discharge pattern for epileptiform activity, the rhythm for slowing. A waveform is a property in SCORE rather than a finding, so "spike", "polyspike" and the like are synonyms that set it on epileptiform activity. A word-form synonym matches from its first three letters and an acronym, written with two or more capitals, only whole. Every result and the chosen finding show their group's short name from `FINDING_GROUPS`, because a search for "spike" otherwise offered only the critical-care spike-and-wave pattern, whose name does not say it is one.

The EEG toolbar's annotate tool is the cursor tool `'annotate'`, so it and the inspect tool exclude each other. With it on, EegViewer turns a click on the plot into an instant on the clicked channel and a drag into a span, global between channels or with Shift held; the plot's `globalDrag` prop lets a drag start between channels, which otherwise only Shift allows. Holding Ctrl collects selections instead, and releasing it annotates them, one event per span. Ctrl is tracked from window key events rather than read off the pointer events, because a drag's events carry the modifier state of its pointerdown and the release that ends a collection is a key event. Escape and the other mouse button cancel a drag or a collection in progress and leave the tool on; Escape with nothing in progress turns it off, as does a right-click on the plot. Whether a press closes an overlay (the editor, a context menu, the channel menu, the analysis window) is noted at pointerdown, before the plot's own handler closes it, and a click that did so goes no further, so closing the editor adds no event; a drag is deliberate and still annotates. A right-press on an event's label opens the context menu's `'annotation'` target, whose Delete removes the event through the undoable path. A second button pressed during a drag never arrives as a pointerdown: the browser reports a chorded press as a pointer move, on the overlay that is tracking the drag. `trackPointer` in [PointerEventOverlay.vue](src/app/overlays/PointerEventOverlay.vue) takes an optional `chord` handler for it, which ends tracking without calling `up`; a cancel written as a pointerdown branch does not see the press.

EegViewer keeps the annotation last saved from the editor, and the repeat hotkey (Shift+A) copies it to the selections, or to the cursor with none. The editor's `stamp()` saves and turns the annotate tool on with that annotation loaded, so a click adds an instant copy on the clicked channel, a second quick click, which the plot reports as a double click, adds another, and a drag adds a span; turning the tool off ends stamping, and the tool's tooltip names what is stamped, published as the module property `eeg.annotation-stamp`. A copy takes the class and codes, never the text, which describes one instance; its finding is moved to its own channels by `relocatedFindingCode`, with a side that followed the old location following the new one and a maximum kept only where it still lies, the same rule the picker applies when the location is edited.

Copies join a finding group, written as `ID/<n>` last in the finding's group, which [findingProperties.ts](src/app/modules/eeg/findingProperties.ts) reads and writes; the first copy of an ungrouped annotation takes the next free number for both. The numbers run from 100 to 999 within a recording, because the platform holds back 0 to 99 and its validator refuses them, so a picker that wrote one would have its save refused. Which code carries a group is a module's business: [eventGroups.ts](src/app/views/biosignal/eventGroups.ts) holds a registry of readers per standard, as `eventNames` does for namers, and the shared `eventGroupFocus` that the sidebar, the plot labels and the EEG navigator mark a group by. Whatever sets or clears an event's `isActive` updates `eventGroupFocus.active` with it, since the views do not watch every event. The hovered group changes only when the pointer reaches or leaves an event, so the navigator redraws on it too, drawing the members the full height of the strip and at least two pixels wide. An event moved from under a still pointer reports no leave, so the plot overlay clears the hover on every change of the view start, and a pointer move over an event sets it again. An event also joins a group from the picker's Browse menu, whose "Finding groups" entry lists the recording's groups with the number, finding and size of each, from `recordedFindingGroups`; joining takes the finding and properties of the group's earliest event, moved to the event's own location as a copy's are, so a group never holds different findings.

### The channel survey

The survey tool is the cursor tool `'survey'`, beside inspect and annotate, toggled with `S`. With it on, a drag with the main button anywhere on the plot (`globalDrag`, as for the annotate tool) draws one range across every channel, which [useChannelSurvey.ts](src/app/views/biosignal/useChannelSurvey.ts) holds and measures: amplitude, peak to peak or RMS, and the dominant frequency, computed in [channelSurvey.ts](src/app/views/biosignal/channelSurvey.ts), the frequency through [spectrum.ts](src/app/views/biosignal/spectrum.ts), which the FFT tool also draws its background-relative spectrum and dominant rhythm with. A least-squares line is removed before the spectrum, since an offset or a slow drift leaks through the window into the lowest bins. EEG power falls with frequency, so the highest bin in the window is usually its lower edge whether or not a rhythm is present; the dominant frequency is instead the local peak rising highest above a power law fitted to the window in log-log space, and only one rising at least 3.5 robust standard deviations of the window's scatter about that fit, so that background with no rhythm shows none. A row with no dominant frequency shows instead, in italics to set it apart from a measured frequency, the module's `frequencyBands` band with the highest mean ratio of power to the same fit, when that mean is at least 3.5 standard errors above 1 (the robust scatter as a ratio over the square root of half the band's bins). Raw band power would not do, since the falling background gives delta the most power on nearly every channel, and nor would a mean of log ratios, which flattens a narrow peak across a wide band. The scatter is measured per range because a short range's spectrum scatters several times as far as a long one's. [SurveyRange.vue](src/app/views/biosignal/overlays/SurveyRange.vue) draws the range and moves it by its edges or as a whole through `trackPointer`, and [SurveyResults.vue](src/app/views/biosignal/overlays/SurveyResults.vue) shows a row level with each channel's baseline.

- **One read of every channel, exempt from displacement.** The survey reads with `displaceable: false`, so a page draw can neither drop it nor be dropped by it (core AGENTS.md, MontageService). Only one read is out at a time: a change while it runs marks the survey stale and is measured when it ends, and a drag is measured after the pointer rests, so a drag never queues a read per move. The analysis window's selection reads and source localisation read the same way, for the same reason.
- **Where the column goes depends on the timescale.** With a fixed page length (`secPerPage`), the column takes its width from the plot: `.main` gets a right margin of the column's width, the column sits in it, and the width is added to the layout's `xOffset`, so the page is fitted into what is left and keeps its length and its epoch boundaries. With a physical timescale (`cmPerSec`), it lies over the right end of the plot inside `.main`, opaque, so the plot keeps its width and its timescale; like the sidebar it is then left out of `plotDimensions` and counted in `visibleRange` through the layout's `coverWidth`, so paging steps by the part of the page left uncovered. The off-page test and the `Show` button use the same range either way. The column comes with the tool rather than with the first range, so the page does not change under a drag.
- **Rows take their channel's trace colour.** EegViewer gives the composable a colour per channel from [traceColor.ts](src/app/modules/eeg/traceColor.ts), the same function EegPlot draws its traces with, so the two cannot disagree. A grey or black trace gives its row no colour, leaving the theme's text colour. A change under `eeg.trace` recolours the rows without measuring again.
- **EEG and MEG channels only.** EegViewer passes `useChannelSurvey` an `isSurveyed` predicate of `modality` `eeg` or `meg`; any other channel keeps its row, with no measures, so the rows stay level with the channels.
- **How the column shows a frequency.** `surveyFrequencyText` in channelSurvey.ts keeps one decimal below 10 Hz, where the spectrum's half-hertz steps are a large part of a slow rhythm's frequency, and rounds to the whole hertz from 10 Hz on, which keeps the column narrow; a whole value shows no decimal.
- **The amplitude mark.** `eeg.tools.surveyRange.amplitudeMark` (`off`, `below`, `at-or-below`, `at-or-above`, `above`) and `amplitudeLimit` in µV bold a row's amplitude through `isAmplitudeMarked` in channelSurvey.ts. The comparison takes the measured amplitude, before the column rounds it, rounded only to a nanovolt so that a unit conversion's floating-point error cannot decide a tie, and only a voltage unit is compared; MEG rows are never marked. The mark is display only and measures nothing again.
- **What measures again.** A montage change, a filter change (announced after the worker has the filters) and a change to `amplitudeMode`, `minFrequency` or `maxFrequency` under `eeg.tools.surveyRange`, which EegViewer compares with the values last measured with, so a setting that only changes how the measures are shown does not read again; a channel layout change only moves the rows, unless the number of drawn channels changed. The range is kept in recording seconds and survives paging; the column keeps its last measures while the range is off the page.
- **Page mode.** The column's `Range` / `Page` button switches EegViewer's `surveyPage`: the survey then measures `[displayViewStart, displayViewStart + visibleRange]`, so what the column and the sidebar cover is left out, and measures it again, after the drag delay, when the drawn view moves or `visibleRange` changes. Page mode releases the cursor tool and keeps the column while any other tool is taken up; taking up the survey tool, from the toolbar, the hotkey or the `Range` button, ends page mode and starts a range to draw. `eeg.tools.surveyRange.openPageOnLoad` starts page mode when the viewer mounts.
- **Lifetime.** A range survey ends with the tool, including by Escape, and a page survey when the survey tool is taken up; both end with the viewer. A cascade montage takes no survey: the tool is refused on one, and switching to one ends either kind.

### Event names

A new event is created with an empty label, and what it is shown by is worked out when it is shown, in [eventNames.ts](src/app/views/biosignal/eventNames.ts): the typed label, else the name of its primary code, else its class label. Never store the derived name as the label; a coded event with no typed label carries no free text, and a stored name would no longer follow its code. A module names its standard's codes with `registerCodeNamer`, as EegViewer does for `hed`. Its optional third argument lists what a code says, which the plot shows for a coded event in a `wa-tooltip` on the label, joined with semicolons, in place of the native title; the EEG module lists the HED tags by `hedTagLabels`, without the group number and with a `Sensor-list`'s electrodes separated by commas so the semicolons stay unambiguous. The tooltip anchors by the label's id, which is unique per event, so code inside an annotation element finds its label by the `.label` class. The primary code is the code of the first registered standard the event carries, a display convention that ranks nothing; a finding written with its properties as a HED group puts the finding first so the name follows it. An event template passes `value: null`, because core's `labelFromTemplate` would otherwise show the value in place of the empty label. Every surface that shows an event's name goes through `eventDisplayName`, the MNE export included, since MNE has no field for codes.

### Where a message goes

A component's `$t` calls `T(key, this.$options.name, …)` in [src/i18n/index.ts](src/i18n/index.ts), which looks the key up under `components.<Name>.` first, then at the root of the locale, then returns the key itself. The English text is the key, so a message without placeholders needs no entry at all. One with placeholders does, because vue-i18n only interpolates a message it finds. Put that entry in the component's `<Name>.json` under [src/i18n/locales/](src/i18n/locales/)`<locale>/` when one component uses the message, and at the root of [en.ts](src/i18n/locales/en.ts) when several do, or when it comes from a resource's `getMainProperties()` and is translated wherever the resource is shown. `<Name>` is the component's `name` option, not its file name. [tests/i18n-interpolation.test.ts](tests/i18n-interpolation.test.ts) fails a call whose key is in neither place.

`resolveMessage` is what lets a component file serve a sentence: vue-i18n reads a key as a dotted path, so `components.X.Please wait...` would otherwise match nothing.

### EEG module registration

Source: [src/app/modules/eeg/index.ts](src/app/modules/eeg/index.ts)

The `runtime` export is a plain object (not a class) that satisfies `InterfaceResourceModule`:

**`applyConfiguration(config)`**: processes a `EegModuleConfiguration` JSON (from config file or inline object):
- `epochMode.enabled/epochLength/onlyFullEpochs`
- `extraMontages`: per-setup arrays of montage templates (URL strings → fetched, or inline objects)
- `extraSetups`: setup config objects (URL strings → fetched)
- `hotkeys`: annotation, examine, fft, repeat, topogram hotkeys
- `hedScore`: the finding picker's `palette` of tags and the host's `policy` provider, called when the picker first opens

**Component getters** — all lazy-loaded:
```ts
getViewerComponent: () => loadAsyncComponent(() => import('./components/EegViewer.vue'))
getControlsComponent: () => loadAsyncComponent(() => import('./components/EegControls.vue'))
getFooterComponent: () => loadAsyncComponent(() => import('./components/EegFooter.vue'))
```
These are called by the store's `getResourceViewer/Controls/Footer` getters whenever the active resource modality is `'eeg'`.

**`resourceLifecycleHooks.created(resource)`**: called when a new `EegResource` is added to the runtime. Automatically applies all `settings.extraSetups` and `settings.extraMontages` to the resource — this is how consumer-specific montage configurations propagate into newly loaded recordings without touching core EEG module code.

**`setPropertyValue`**: initially a no-op stub. Overridden by `AppStore.addModule()` to:
```ts
module.runtime.setPropertyValue = (property, value) =>
    this.runtime?.setModulePropertyValue('eeg', property, value)
```
So EEG actions like `SET_SENSITIVITY` call `runtime.setPropertyValue('sensitivity', value)` → `RuntimeStateManager.setModulePropertyValue('eeg', 'sensitivity', value)` → updates the EEG module's settings in the core runtime.

**EEG-specific Vuex actions** (prefixed `'eeg.'`):
- `eeg.set-active-montage`, `eeg.set-sensitivity`, `eeg.set-timebase`
- `eeg.set-highpass-filter`, `eeg.set-lowpass-filter`, `eeg.set-notch-filter`
- `eeg.set-cursor-tool`, `eeg.set-open-sidebar`, `eeg.set-report-open`, `eeg.set-annotation-stamp`
- `eeg.toggle-annotation-sidebar` (broadcast only)

All injected into the live Vuex store via `hotUpdate()` when `loadModules()` runs.

### Native media module

Source: [src/app/modules/native/](src/app/modules/native/)

Video, audio and raster images, which the browser decodes itself. The module carries both halves a modality needs, because there is nothing for a `*-module` package to do: `NativeMediaResource` holds only the file's URL and is `ready` on construction, `NativeMediaLoader` implements `StudyLoader` without an importer (a URL study keeps the URL, a file study uses the object URL minted for the file, and `createListedResource` lists either the same way, ready as listed), and `NativeMediaViewer.vue` renders the `<video>`, `<audio>` or `<img>` in the media view, showing a message when the element reports an error. The modalities are `audio`, `image` and `video`, the names `MediaInterface.getMediaElement` resolves.

Register one with `registerNativeMedia(ctx, modality)`, which adds the core module, the `media/<modality>-file` and `media/<modality>-url` importers and the interface module. Each modality gets module objects of its own from `nativeMediaModules(modality)`: `AppStore.addModule` rebinds `runtime.setPropertyValue` to the name it registers, so one object shared across three names would answer for the last of them only.

### Radiology module

Source: [src/app/modules/rad/](src/app/modules/rad/), view [src/app/views/radiology/](src/app/views/radiology/)

A radiology study the application reads nothing of: the host serves a page that renders it (a DICOM viewer on the host's own mount, typically), and `RadiologyResource` holds that page's address and is `ready` on construction. `RadiologyLoader.createListedResource` lists one from the address a host gives, ready as listed, so activating it loads nothing. `RadiologyLoader` takes a study only from a URL, through the `rad/viewer-url` importer `registerRadiology(ctx, options?)` adds with the core and interface modules; a file or a directory has no page and is refused.

The page is framed inside the application's own chrome, so its address is held to the standard of application code ([viewerUrl.ts](src/app/modules/rad/viewerUrl.ts)): an `http:` or `https:` page of the application's own origin, or of an origin the host named in `options.allowedViewerOrigins` (`{ allowedViewerOrigins?: string[] }`, such as `['https://viewer.example.org']`). The application's own origin is always allowed, so a host serving its viewer from its own mount names nothing; registering again replaces the origins named before, and an entry that is not an `http:` or `https:` origin is logged and left out. `resolveViewerUrl` is the one check: the loader runs it when a study is listed or loaded and refuses the study, and the view runs it again before it frames anything, so a `javascript:` address never runs in a frame that inherits the application's origin and a foreign page is never presented as part of the application. The frame carries no `sandbox` attribute, since a page of an allowed origin needs scripts and its own origin, and a sandbox granting both restricts nothing.

The module's `compatibleView` is `radiology`, and [RadiologyInterface.vue](src/app/views/radiology/RadiologyInterface.vue) frames the active radiology resource's page through [RadiologyFrame.vue](src/app/modules/rad/components/RadiologyFrame.vue), which the side pane uses as well. The frame is created on first activation and kept, page and state, while another view is active, unless a side pane claims it: one radiology viewer runs at a time, and [frameClaim.ts](src/app/modules/rad/frameClaim.ts) names the host that frames it. The view claims it whenever it is shown with a study, and frames the page anew after a pane held it. Each study shown gets a frame of its own: the frame is keyed by the study's id, the resolved address and the retry count, so activating another study replaces the frame rather than navigating it and a frame's history never holds another study's page. The frame passes on the messages of its own page only; what a message may ask is the host's decision. The frame is dropped and the view left empty once the active dataset no longer holds the study: another dataset became active, or the study was removed or destroyed. The view re-checks at the `set-active-resource` and `set-active-dataset` mutations, at core's `remove-resource`, `set-active-dataset` and `set-active-resource` events, and when it becomes the view shown, since a study can leave the dataset while the view is hidden. A loading state covers the frame until its page has loaded; a page of the application's own origin that then turns out blank or unreadable is replaced by a message offering a retry, which frames the page anew, and the way back. A page of another allowed origin cannot be read, so that check does not cover it. The viewer stays in a page of its own on purpose: a radiology viewer brings global styles, a router reading the page URL, document-wide hotkeys and often a content policy of its own, none of which can share the application's document. The radiology footer, [RadiologyFooter.vue](src/app/modules/rad/components/RadiologyFooter.vue), shows the trail dataset › parent › study, where the parent step appears for a study listed as a child of a dataset member, a recording it is attached to. The dataset step closes every resource and then returns to the view that lists the dataset: the default view, or the first registered view other than the radiology one where no view of that name exists. It awaits the `set-active-resource` dispatch, which settles once the other resources have been deactivated, before it switches the view, so the two never run unordered. The parent step closes the study and shows the parent. The steps are [wayBack.ts](src/app/modules/rad/wayBack.ts), so the trail and the framed page's Back cannot disagree.

**The side pane.** A study attached to a recording is one of the recording's `childResources`, and the biosignal view can show it beside the recording. The mechanism is the view's and knows no radiology: a module whose resources can be shown that way gives its interface runtime a `getPaneComponent`, read through the store getter `getResourcePane`, and the rad module's is [RadiologyPane.vue](src/app/modules/rad/components/RadiologyPane.vue). A view that hosts a pane sets `sidePane: true` on its registration. [DefaultFooter.vue](src/app/footers/DefaultFooter.vue) then offers a toggle per modality of the shown resource's children that has a pane, and `set-side-pane` stores the modality in `APP.sidePane`, not a resource, so the pane follows the shown resource to the next one with a child of that modality. [BiosignalInterface.vue](src/app/views/biosignal/BiosignalInterface.vue) always splits its viewer area, so opening the pane mounts no viewer anew, and draws the pane only while it is the view shown, so a hidden pane holds no viewer page. The choice of child and theme is in [src/app/views/sidePane.ts](src/app/views/sidePane.ts): the first child of the modality, and the theme of the view the child opens in (`own`), or the host view's when the host module's settings set `sidePaneTheme: 'view'`, so the two halves change together. The pane closes on its page's `epicurrents:radiology:return`, from its own frame and the page's origin, and opens the study in the radiology view as the recording's child. While the pointer is over an annotation event's label, [AnnotationLabels.vue](src/app/views/biosignal/overlays/AnnotationLabels.vue) dispatches `InterfaceEvents.ANNOTATION_HOVERED` under `EventScopes.INTERFACE`, carrying the event's electrodes, which `eventElectrodeNames` in [eventChannels.ts](src/app/views/biosignal/eventChannels.ts) names by the record montage, and `ANNOTATION_UNHOVERED` once the pointer leaves or the event leaves the view. The radiology pane forwards the two for its own recording into its frame as `epicurrents:radiology:highlight` with `contacts` and `epicurrents:radiology:clear`, to the page's origin and only while it holds the frame. A page whose study places contacts posts `epicurrents:radiology:contacts` with their `count` once it has loaded; the pane answers with `epicurrents:radiology:show-contacts` and the state of the toggle it then offers in its header, which keeps the page from showing a toggle of its own, and posts its last highlight again, since the page is a new one after every load. The pane's header can also detach the frame into the document's [detachable window](#the-detachable-window) (`DetachedWindow`, inline, so the frame returns to the pane when the window closes), and the pane takes it back when it gives up the frame. While the frame is detached the pane minimises itself with `set-side-pane-minimised`: the view collapses the pane's slot so the recording takes the whole width, the footer offers a restore button beside the pane's toggle, which clears the flag and the pane then takes the frame back, and `set-side-pane` clears it too. The window takes the pane's theme, which the view provides to its pane as a `SidePaneHost` under `SIDE_PANE_HOST` ([sidePane.ts](src/app/views/sidePane.ts)), since the pane itself knows nothing of the view it is in. Moving an iframe between documents loads its page anew, and its page then posts to the Picture-in-Picture window, its new parent, so [RadiologyFrame.vue](src/app/modules/rad/components/RadiologyFrame.vue) listens to the window holding the frame from each load on, as well as to the application window. A view also announces the events under its main cursor: [cursorEvents.ts](src/app/views/biosignal/cursorEvents.ts) dispatches `InterfaceEvents.CURSOR_EVENTS_CHANGED` with their ids and electrodes each time the set under the cursor changes, never per move, counting an event from its start up to its end and an instant event never. Which events count is a matcher the view supplies, because it is a question about codes: the EEG viewer's is [modules/eeg/cursorEvents.ts](src/app/modules/eeg/cursorEvents.ts), reading the `cursorEvents.codes` setting, which by default counts the HED-SCORE seizures (`Epileptic-seizure`, `Electroencephalographic-seizure` and every term below them, loading the term index on first use). The EEG viewer announces on every main-cursor position, again when the recording's events change, and once more as it unmounts, with nothing under the cursor. The pane highlights the cursor's contacts while no label is hovered, gives a hovered label's contacts precedence, and returns to the cursor's when the pointer leaves the label, so dragging the cursor through a seizure annotated contact by contact shows its spread. The view's component maps are `shallowReactive`: its controls and footer depend on the maps alone, since the viewers render inside the split panel's slot and their redraw does not reach the view's own template. A framed page takes every pointer and key event over it, which two things answer. wa-split-panel follows a divider drag on the application's document, so [SplitPanelView.vue](src/app/views/SplitPanelView.vue) stops the frames in its slots taking pointer events while a drag lasts; without that the divider stops at the frame's edge and the drag never ends. The viewers' hotkeys listen on the window, which hears no key while a frame has the focus, and a plot prevents the default action of a press, so the view blurs a focused frame on a press over the viewers (`reclaimFocus`), which hands the keyboard back with the click a reader makes anyway. A frame of the application's origin also shares the renderer process, and with it Chrome's budget of about sixteen live WebGL contexts, of which Chrome drops the oldest for every one over and never gives it back. The oldest is the signal plot's, so [WebGlPlot.ts](src/components/plots/biosignal/WebGlPlot.ts) takes a new canvas and context when it loses its own and draws its traces again, logging a warning; the dicom plugin's OHIF configuration keeps Cornerstone's rendering pool to one context while framed for the same reason.

The framed page asks for the way back by posting `{ type: RADIOLOGY_RETURN_MESSAGE }` (`epicurrents:radiology:return`) to its parent window. The view honours it (`isReturnRequest`) only from its own frame's window and from the origin of the page the frame was pointed at, which is the application's own or one of the allowed origins, and only while the radiology view is the one shown and the study is still the one open in the active dataset: the view stays mounted behind the others, and a request arriving late would otherwise close what the user has moved on to. It takes the nearest step of the trail: the parent, or the dataset when the study has none. The viewer's keyboard shortcuts do not reach a focused frame.

---

## Biosignal trend rendering

A **trend** is a derived per-epoch signal computed from one or more montage channels; the trend assets, their math and the worker plumbing all live in `@epicurrents/core` and the modality modules, and the interface only renders what those produce. The interface side is a strip component that reads the active montage's `trends` property and dispatches on `trend.derivation.type`.

### `EegTrend.vue` (general-purpose trend strip)

[src/app/modules/eeg/components/EegTrend.vue](src/app/modules/eeg/components/EegTrend.vue) is a standalone component (not coupled to `EegNavigator`). It:

- Mirrors the navigator's horizontal layout: 80 px left gutter for derivation labels, plot canvas in the middle, 30 px right padding for the amplitude scale and to keep the x-axis aligned with the navigator below it.
- **Two-canvas pattern** (same as `EmgNavigator`): heavy `drawTrends()` paints the bands on the main canvas; lightweight `drawViewbox()` paints the red view-position bar on a second absolutely-positioned canvas. Scrolling only repaints the viewbox layer.
- **Viewbox bitmap is height-fixed at 1 px** and stretched to fill the strip via CSS (`:style="{ width, height: canvasHeight - 2 + 'px' }"`). The width attribute must also be set in CSS — modern browsers compute an implicit `aspect-ratio` from the canvas `width`/`height` attributes, and leaving CSS width unset makes the canvas explode horizontally when only the CSS height is bound. With a fixed bitmap height, `height` changes on the trend strip never auto-clear the viewbox bitmap, so the red bar survives resizing without a redraw.
- Subscribes to the active montage's `trends` property and to each trend's `'trend-epoch'` / `'trend-complete'` events for progressive rendering.
- Dispatches by `trend.derivation.type`: today only `'amplitude'` (`_drawAmplitudeBand`) — new types add new branches and new `_draw*` methods.
- `displayMode` prop ("separate" / "superimposed" / null=fallback to setting) is overridable by the parent so layout breakpoints can force `superimposed` when the strip is compressed.

#### Amplitude scale and zero-line

- The right 30 px padding hosts a small Hellström-Westas amplitude scale. Tick markers at 10, 20, 50, 100, 200 and 500 µV — 10 and 100 are labelled, the rest are bare tick lines. Compression follows `compressAmplitudeValue` in `@epicurrents/core` (`src/util/signal.ts` there) so tick y-positions match the rendered band exactly. The `compressMicrovolts` helper in `EegTrend.vue` duplicates the formula for the label positioning, deliberately kept local because the scale is presentation-only.
- The scale anchor (`.scale`) is positioned at `right: 30px` (= the canvas's right edge). Tick lines extend leftward into the canvas; numeric labels float rightward into the padding. Both are vertically centred on their value's y-coordinate via `transform: translateY(-50%)`.
- In stacked (separate) mode the scale is drawn per slot. In superimposed mode there's a single full-strip scale.
- A **zero-line separator** is drawn between adjacent slots in stacked mode (`drawTrends` final loop). The separator is the bottom of the upper slot and the top of the lower slot — i.e. value = 0 for the upper trend. Painted in the navigator's `borderColor`.

#### Derivation labels — side-aware colours and slot anchoring

- Side-aware colour resolution: `_sideColorForTrend(name)` matches the trend's `aeeg-<id>` name and returns `SETTINGS.trace.color.sin` (`left`), `.dex` (`right`), or `.mid` (`central`/`mid`). Falls back to the colour stored on the trend asset itself. This keeps trend bands in sync with the EEG side-colour theme so a single setting change re-themes both raw EEG traces and aEEG bands.
- Labels render text first, colour dot second — the dot sits closest to the trend band on the right.
- **Layout modes** (`labelStyles` computed):
  - `layout-separate`: each label is `position: absolute` with `bottom: canvasHeight - slot.bottom + 'px'`, anchoring its bottom edge to the slot's zero-line.
  - `layout-superimposed`: container is a `flex-direction: column; justify-content: flex-end; align-items: flex-end` so labels stack at the bottom-right of the combined area.
- Labels are right-aligned via `right: 0.5rem` in separate mode and via flex `align-items: flex-end` in superimposed mode. The legend shows the **electrode/derivation name only** (`C3`, `P3-P4`, …) — no side prefix, because the side colour already conveys the hemisphere.

#### Trend settings — which side owns a setting

A trend setting that changes what the worker computes (epoch length, bands, referencing) belongs to the module settings in core's `CommonBiosignalSettings.trends`; one that changes only how the result is drawn belongs to `EegInterfaceSettings.trends` in [config.ts](src/app/modules/eeg/config.ts). Both sit under the same `eeg.trends.<type>` path and `SETTINGS` reads the two trees through one proxy, in which an interface-side value shadows a module-side one of the same name.

- A deployment's `trends` configuration carries both kinds, and `applyConfiguration` passes what it does not recognise to the module side. A display setting therefore has to be split off there and written to the interface settings, as the spectrogram's `mode` and `relativeToBackground` are: passed on with the maths knobs it lands on the module side, beneath the interface default, and has no effect.
- The spectrogram's levels come from [columnLevels.ts](src/app/modules/eeg/trends/spectrogram/columnLevels.ts), which fits the background with `fitBackground(…, rejectPeaks = true)`. The FFT tool and the channel survey call the same function without rejection, their peak and band thresholds being calibrated against the plain fit.

### `EegNavigator.vue` — also uses the two-canvas viewbox split

Identical pattern: `drawNavigator()` paints the heavy content (events, highlights, channel rejection, cached/loaded bars, interruptions, ticks), `drawViewbox()` paints the red bar on a second canvas overlay. `RESOURCE.onPropertyChange('displayViewStart', drawViewbox)` and the `visibleRange` watcher both target `drawViewbox` only.

CSS pattern (applies to both):
```css
.timeline { position: relative; }
.timeline > canvas + canvas { position: absolute; top: 10px; left: 0; }
```

The viewbox canvas also gets `style="pointer-events: none;"` inline so clicks pass through to the main canvas.

### EegViewer split-panel layout (with trend strip)

The viewer is two nested `SplitPanelView` instances ([src/app/views/SplitPanelView.vue](src/app/views/SplitPanelView.vue) wraps `wa-split-panel`):

```
outer (orientation=vertical, primary-slot=end)
├── start: inner split (horizontal: plot | annotation sidebar)
└── end: bottom-stack
        ├── EegTrend           (flex 1 1 auto, min-height: 0)  ← optional
        └── EegNavigator       (flex 0 0 auto)
```

**Bottom-slot sizing breakpoints** (all in `EegViewer.vue`):

| Bottom slot height | Behaviour |
|---|---|
| `< 75 px` | Forbidden — clamped by `:primary-size-bounds[0]` |
| `75 px` (no trend) | Navigator only, full slot |
| `75 px` (trend on) | Trend hidden, navigator owns full slot (`effectiveTrendVisible = false`) |
| `75–115 px` (trend on) | `trendHeight < 40` → trend hidden, navigator gets full slot |
| `115–155 px` (trend on) | Trend shown, forced `'superimposed'` mode (`trendHeight < 80`) |
| `≥ 155 px` (trend on) | Trend shown, mode follows `SETTINGS.aeeg.displayMode` |

**Toggling**: `eeg.set-trend-visible` (payload `boolean`) and `eeg.toggle-trend-visible` are broadcast Vuex actions. `EegViewer.subscribeAction` listens and calls `setTrendVisible(visible)`, which:
- Sets `trendVisible` (local ref).
- On toggle-on: expands `navigatorHeight` to `75 + 150 = 225 px` if it's currently smaller. (We don't shrink past a user-set larger size.)
- On toggle-off: **snaps back** to `75 px` per the design choice — the trend's size is not remembered.

**`SplitPanelView.primaryStartSize` reactivity gotcha**: the prop name suggests "initial" but the watcher in `SplitPanelView.vue` mirrors the prop → internal `primarySize` ref so updates after mount actually move the divider. Without the watcher, `navigatorHeight.value = newSize` from a parent has no visual effect.

**Bottom-slot bounds** (`bottomSlotBounds` computed) are dynamic:
- Trend off: `['75px', '20%']` (legacy cap)
- Trend on: `['75px', '40%']` (allow room for the trend strip)

### The user's montages and the montage editor

Source: [src/store/userMontages.ts](src/store/userMontages.ts), [src/app/modules/eeg/userMontages.ts](src/app/modules/eeg/userMontages.ts), [src/app/modules/eeg/montageEditor/](src/app/modules/eeg/montageEditor/)

**Storage.** A user's montages are one versioned document, kept in `localStorage` under `epicurrents.montages` and mirrored to `app.userMontagesBackend` when the host sets one. The browser copy is written whatever the settings cookie says, because saving a montage is an explicit request; where storage is refused, the montages live in memory and `getUserMontageStorage` says so, which the editor shows. Every montage carries the time it last changed and a deletion leaves a tombstone for ninety days, so two copies merge without losing a montage or bringing back a deleted one: the browser and the account at load, other tabs through the `storage` event, and a write the account refuses with 409 because another tab saved first. A write names the revision it read, nothing is written to the account before it has been read, and a document of a newer format is never overwritten. The size cap matches the platform's `viewer-montages` document scope.

**On a recording.** A recording gets the user's montages, and its own session-only ones, from `syncUserMontages`, after its own and the host's extras and before the default montage is chosen, since the default may be one of them; `eeg.defaultMontage` matches a user montage by its whole `user:<id>` name. `watchRecordingMontages` keeps them in step while the recording is shown and remembers the previous montage for the rotate control. Switching to or from the editor's draft is not remembered, and the raw signals count only once they have been shown, so a recording that opened on a montage has nothing to go back to.

**The montage control is a menu.** `wa-option` has no submenus, so the montage control is `type: 'menu'`, rendered by [MenuControl.vue](src/app/controls/MenuControl.vue) as a dropdown whose trigger shows the label of the item matching its value, and a `DropdownItem` with `items` opens a submenu. The other controls stay selects. Editing, pinning and deleting live in the editor's montage list rather than inside menu items.

**Hotkeys.** Shift and a digit select the pinned montages in pin order, through `pinnedMontageSlots`; Digit0 rotates. A hotkey that takes Shift is matched by its physical key in `useBiosignalKeyboard`, since Shift changes `event.key` by keyboard layout. Under `hotkeyAltOrOpt` every hotkey is matched by its physical key, so the first one listed wins, which is why EegViewer lists the slot hotkeys before the core montage hotkeys that share their keys.

**The editor** is opened through the `montage-editor` module property and mounted by EegViewer in a detachable window. It edits a grouped template directly through the pure functions in [model.ts](src/app/modules/eeg/montageEditor/model.ts), each returning a new template. A montage's kind only decides how pairs are shown and how new chains are made, so changing it never loses a derivation. The template is previewed on the recording as the draft montage. The viewer closes the editor through its `requestClose`, so that changes not yet saved are asked about: saved, discarded (the montage shown before the editor comes back) or kept for the session as a montage that is never stored. An electrode left out of the common average without its homologue raises a notice, never a refusal, since a one-sided exclusion can be what the reader wants. The channel context menu offers the same exclusion for one recording, through the montage's `setAverageExclusions`; the menu is shared by every biosignal viewer, so the homologue rule reaches it as the `homologueOf` prop rather than as an import of the EEG module.

---

## The detachable window

[src/app/windows/](src/app/windows/) holds the window that the viewer and its host page both open their floating panels in, published as the `./window` subpath. `DetachedWindow` teleports its slot into the window while `open` is set. With `inline` the content is shown in place while the window is closed and moves in and out without remounting, so its state survives; without it the content exists only while the window is open. `width` and `height` are the content area's, inside the window's padding, so a window is the same size around its content in the page and in Picture-in-Picture. `resizable` is off by default: a fixed layout keeps its size, and in Picture-in-Picture, which the user can always resize, stays centred at it.

**One window per document.** The host, `getWindowHost` in [windowHost.ts](src/app/windows/windowHost.ts), is kept on `globalThis` under `Symbol.for('epicurrents.window-host')` and installed by the first bundle that asks, because the viewer and its host page are separate bundles with separate Vue applications that would otherwise each hold a slot of their own. Opening a window first closes the open one through its owner's `close`, whichever application owns it. This is also why the component uses no store and only relative imports: the platform SPA compiles it from source, where a `#` specifier resolves into the SPA's own tree.

**Picture-in-Picture, or a window over the page.** Document Picture-in-Picture is used where the browser offers it and the request comes within a user activation, which in practice means Chromium; otherwise the window is a non-modal frame over the content's own root, inside the viewer's shadow root for viewer content so the viewer's styles still reach it. Either way the content leaves its ancestors behind, so `context-class` puts their classes on an element around it that generates no box (`display: contents`): descendant rules and inherited values reach the content, while a rule styling the class's own element, as `.epicv-app` lays out the application root as a grid, has no box to act on; viewer content passes `appContextClass(view)` from [appContextClass.ts](src/app/appContextClass.ts), the classes of the application root. The window's own surface, the in-page frame or the Picture-in-Picture body around the content, follows the page unless `theme-class` gives it a theme, for content shown in another theme than the page's. While a Picture-in-Picture window is open the page's stylesheets, those of the content's root and the document element's class are mirrored into it, the viewer's shadow-root style element included as it is rewritten. It works under cross-origin isolation.

**Switching and remembering.** The in-page window carries a detach button where Picture-in-Picture is offered, and a Picture-in-Picture window a return button in its top-right corner; Chrome's own return button is hidden with `disallowReturnToOpener`, because the page cannot tell it from the window's close button and both would close. A switch opens the other window first and hands its handle to the request's `onMoveTo`, which moves the content straight across before the old window is removed, so the content never unmounts. A window opens the way the user last switched it, kept in `localStorage` under its `name`, and one without a choice of its own follows the last switch made in any window. The corner button covers the top right of the body, and the window publishes its width to the content as `--epicurrents-window-actions-width`; content that puts something there, like the analysis tools' legend, keeps clear by that much.

**Closing.** `before-close` is asked when the user closes the window, before anything is removed, and returning false keeps the window open: content that asks about unsaved changes answers it and shows its question in the window. A Picture-in-Picture window goes away whatever the answer, so a declined close moves the content into an in-page window, without remembering that as the user's choice. Only the user's close is asked about; a window replaced by another closes regardless. The owner still treats `close` as final and marks its window closed on it rather than waiting for the content to say so. Without `inline` the content is unmounting by then, and a host installed by an older bundle, below contract version 4, never asks.

Three things fail silently once content is in another document, and each is handled here rather than left to the content:

- **Constructed stylesheets.** Chromium clears a shadow root's `adoptedStyleSheets` when its element moves to another document and refuses sheets constructed by another document, so a Web Awesome component moved in renders unstyled, one created there renders empty, and one moved back stays unstyled. [styleBridge.ts](src/app/windows/styleBridge.ts) patches the setter once so sheets are applied as copies built by the shadow root's own window, and re-applies the remembered sheets after a move. `DetachedWindow` calls the host's `prepareMove` and `finishMove` around every teleport; anything else that moves a styled subtree between documents has to do the same.
- **`instanceof`.** The Picture-in-Picture document is another realm, so its nodes fail `instanceof` against this window's classes. The window code tells nodes apart by `nodeType` and `localName`.
- **Window listeners.** Key and pointer events in the Picture-in-Picture window never reach the main `window`. Content that listens on the window listens on its own element's `ownerDocument.defaultView`, as [SignalCursorTool.vue](src/app/modules/eeg/components/tools/SignalCursorTool.vue) does. The viewer's own hotkeys do not fire while the window has focus.

jsdom has neither Picture-in-Picture nor constructed stylesheets, so the tests stand an iframe's window in for the one `requestWindow` returns and give each window a stand-in sheet class: [window-host.test.ts](tests/window-host.test.ts), [style-bridge.test.ts](tests/style-bridge.test.ts) and [detached-window.test.ts](tests/detached-window.test.ts).

## Gotchas

### Core runtime mutations do not trigger Vue reactivity

The Vuex state is the `RuntimeStateManager` instance, so reads through `$store.state.APP.x` return a tracked reactive proxy. Writes performed by the core package do not go through it. Every mutating method on the manager writes through the module-level `state` object it closes over rather than through `this`:

```ts
// @epicurrents/core — src/runtime/index.ts
export const state: RuntimeState = { APP: APP_MODULE, … }
addDataset (dataset) { state.APP.datasets.push(dataset) }
setActiveDataset (dataset) { … state.APP.activeDataset = dataset }
```

Invoking the method through the reactive proxy does not help, because the body never touches `this`. The practical consequence is that no core-owned field — `activeDataset`, `datasets`, `connectors`, the study registries — ever notifies a template or computed property when core changes it.

Interface code compensates by subscribing to the runtime's own event bus (`state.addEventListener([...], handler, caller)`, used in around a dozen components) or to the relevant store mutation, then re-reading. [DatasetNavigator.vue](src/app/navigator/DatasetNavigator.vue) shows the pattern in its most explicit form: an `updateCounter` ref, referenced inside the `groups` computed purely to create a dependency, and incremented from an `add-resource` / `set-active-dataset` / `set-active-resource` listener.

**When adding a component that displays core-owned state**, drive it from a bus subscription rather than assuming the read is live. Interface-owned fields (those `AppStore`'s constructor assigns onto `runtime.APP`) are written through the proxy by store mutations and *are* reactive.

### `wa-reposition` fires before wa-split-panel re-renders — `offsetHeight` is stale

wa-split-panel's `handlePositionChange` calls `dispatchEvent(new WaRepositionEvent())` synchronously, **before** the LitElement render() applies the new grid-template style. `SplitPanelView.handleDividerMove` listens for `wa-reposition` — if it reads `this.end.offsetHeight` at that moment, the value reflects the PRE-RENDER layout and lags the actual divider position by one frame.

This bug had two distinct manifestations:

1. **Programmatic toggle didn't collapse the slot** (trend strip toggle off): an earlier "echo-suppression" filter in `SplitPanelView.primaryStartSize` watcher compared incoming prop values against a tracked `lastEmittedSize` populated from the stale `offsetHeight`. After toggle-on (75 → 225) the stale event poisoned `lastEmittedSize = 75`, and the next toggle-off back to 75 was filtered as an echo.

2. **Manual resize → infinite 2-pixel oscillation** (77 ↔ 79 indefinitely): during user drag, the stale `offsetHeight` consistently lagged the live position by one frame, so the loop `drag → emit(stale) → parent updates navigatorHeight → prop change → wa-split-panel re-renders → emit(new stale) → …` never converged. The previous 1-pixel parent filter caught only single-frame echoes; 2-frame lag slipped through.

**Resolution**: `SplitPanelView.handleDividerMove` schedules its measurement via `requestAnimationFrame`. By the time the callback runs, LitElement has rendered and CSS layout has applied the `clamp(var(--min), …, var(--max))`, so `offsetHeight`/`offsetWidth` accurately reflect the *displayed* slot size. The 1-frame delay (~16 ms) is below the perceptible threshold for resize feedback.

The parent `handleNavigatorResize` filter uses a sub-pixel threshold (`< 0.5`) — real user drags of 1 pixel propagate, while float-precision round-trip echoes still get filtered. The `SplitPanelView.primaryStartSize` watcher carries no echo filter; the rAF defer plus the sub-pixel parent filter together break all the feedback scenarios.

**Why not read `panel.positionInPixels` directly?** That property updates synchronously inside `handlePositionChange` *before* `wa-reposition` is dispatched, so it's live — but it's also **unclamped**: it stores the user's full drag target even when the CSS bounds keep the displayed slot at a smaller size. Propagating it would let `navigatorHeight` grow past the configured maximum (`primary-size-bounds`), which is what made the bounds appear to disappear. `offsetHeight` measured one frame later is the only reading that respects the bounds.

**Guard against invalid values at the parent**: on initial mount wa-split-panel's `connectedCallback` runs before its host is laid out — `detectSize()` returns 0, and the first Vue-driven attribute set computes `Infinity`/`NaN` internally. Any transient `wa-reposition` fired during this window would emit an offsetHeight of 0 (slots not yet laid out). `handleNavigatorResize` guards with `Number.isFinite(next) && next > 0` and rejects, preventing `NaN`/0 from propagating into `plotDimensions[1] = viewerSize - navigatorHeight` and breaking the EEG plot's initial render.

### Module runtime state on `state.INTERFACE.modules` — live getters, not snapshots

The Vuex state has two superficially-similar `Map`s. They actually contain different objects:

- `state.MODULES.get(name)` — the **core** module's runtime (registered via `Epicurrents.registerModule()` → core `RuntimeStateManager.setModule()`). For EEG this is `@epicurrents/eeg-module`'s runtime — without interface-specific fields like `trendVisible`.
- `state.INTERFACE.modules.get(name)` — the **interface** module's combined config + runtime data. Populated by `AppStore.addModule()`.

`AppStore.addModule()` installs live getters on `modConfig` for every non-method property on the interface module's `runtime` (primitives, objects, arrays — methods stay on the runtime itself). The getters read directly from `runtime`, so `state.INTERFACE.modules.get('eeg').trendVisible` reflects the current value rather than a snapshot taken at registration. Existing keys (`schemas`/`settings`) take precedence over runtime keys with the same name.

**Read a runtime field through the property registry, not through this Map.** `getFieldValue('eeg.trend-visible')` (or `getModuleProperty` outside a component) resolves the same value by its declared name, needs no structural cast, and pairs with a change notification — the getters here tell a reader nothing when the value changes, which is why every consumer that used them also had to subscribe to the action that set them. See [Module properties](#module-properties--the-two-owners-behind-one-setter). The getters remain for runtime fields a module has not declared as properties.

### Vuex `subscribeAction(handler)` defaults to `before`

`store.subscribeAction(handler)` invokes the handler *before* the action's mutation handler runs. When `AppMenubar`'s subscribeAction iterates menu items' `reloadOn` callbacks, those callbacks need the post-action state. Use the `store.subscribeAction({ before, after })` form and put the reloadOn dispatch in `after`. Menu-closing logic (pointer-left-app, overlay-clicked) stays in `before` because its effect is independent of any state mutation.

### A main property the navigator has no branch for renders as its own key

`DataResource.getMainProperties()` returns a `Map` that is two things at once: for a state or progress message the key *is* the message and the value carries its interpolation parameters, and for a measured property the key is a field name and the value is the field's value. [NavigatorItem.vue](src/app/navigator/NavigatorItem.vue) branches on the key, and its final branch assumes the first shape — it hands the key to the translator as a message.

So a resource that reports a new field name without a branch here does not fail; it renders whatever the locale makes of that name. A collection's `date` did, and because [en.ts](src/i18n/locales/en.ts) happens to define `date` as a date *format* (`{y}/{m}/{d}`), the value interpolated into placeholders a `Date` has no properties for and the panel showed `//`. Add a branch whenever a resource starts reporting a new key, and render a date through the locale's own `date` / `datetime` format rather than `toLocaleDateString`, so the order follows the language chosen in the application instead of the one the browser is set to.

### A settings menu path that names nothing is inert, not an error

A module's settings live in two objects: the interface config in this package (`src/app/modules/<code>/config.ts`) and the core module package's own config (`epicurrents/<code>-module/src/config/`). `useContext`'s `SETTINGS` proxy joins them, so a menu field's `setting:` path may legitimately name a field in either one. A path that exists in neither resolves to nothing and `setFieldValue` returns false — the control renders, moves, and changes no state. The same applies to a `_userDefinable` key, which then quietly stops the field from persisting.

[tests/settings-paths.test.ts](tests/settings-paths.test.ts) walks every menu path and every `_userDefinable` key of the four biosignal modules against the union of both trees, so a renamed setting fails the suite instead of shipping a control that does nothing.

The two name the same field differently, which is its own trap. A menu field's `setting:` is the qualified path (`emg.trace.color`) and a `_userDefinable` key is the path within the module (`trace.color`), so anything comparing one against the other matches nothing and answers the same way for every field. `getSettingForInput` and `getInputForSetting` in [src/config/index.ts](src/config/index.ts) do exactly that comparison and drop the leading segment before making it; a new caller that resolves user-definability itself has to do the same.

### `valueMap` is `[setting value, input value]`

A settings control whose input cannot hold the stored value declares the correspondence as a `valueMap` on the menu field, stored value first. `[[1, false], [-1, true]]` on a checkbox over a numeric polarity presents `1` as unchecked and `-1` as checked. Both conversion helpers read the pair in that order, and the order is not self-evident from the data: for a boolean-over-number mapping either element satisfies the other's declared type, so a reversed declaration type-checks and converts nothing. [tests/settings-conversion.test.ts](tests/settings-conversion.test.ts) pins it with a colour setting, whose stored value is an array that the input side's type does not admit, so the reversal fails `test:types` rather than passing quietly.
