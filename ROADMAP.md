# @epicurrents/interface — roadmap

General design directions and work deferred from previous implementations. Nothing here describes shipped behaviour — [README.md](README.md) is the current-state description of the package, and [AGENTS.md](AGENTS.md) the in-depth technical reference; each item below links to the section there whose current state it builds on.

**This is not an issue tracker.** Bugs, feature requests and other discrete work items belong in the GitHub issue tracker. This file holds only broad design intent that is not yet actionable as an issue, and it will likely be retired in favour of the external tracker once that practice is established.

## Vuex → Pinia, with a unified property mutator

The interface holds one large Vuex store ([Vuex Store](AGENTS.md#vuex-store-srcstoreindexts)) that serves six unrelated purposes at once. The end state is per-module Pinia stores holding interface state only, with the traffic the store currently carries moving to the event bus, and a single property mutator that hides which layer owns a given property.

This has been deferred several times, and the reason is that "move the store" is the smallest part of the work. Most of what the store does today is not state.

### The boundary

The Vuex state **is** the core `RuntimeStateManager` instance — `createStore()` receives it directly, and `AppStore`'s constructor assigns thirteen interface properties onto `runtime.APP`. Frontend and backend state are one object graph with two owners, and Vue's reactivity currently wraps all of it.

That constructor assignment is the migration boundary, and it is already a clean line:

| Owner | Fields on `APP` |
|---|---|
| Interface — moves to Pinia | `activeScope`, `activeModality`, `componentStyles`, `containerId`, `hasRedoableAction`, `hasUndoableAction`, `isFullscreen`, `plots`, `settingsOpen`, `shadowRoot`, `showOverlay`, `uiComponentVisible`, `view` |
| Core — stays in the state manager | `activeDataset`, `connectors`, `datasets`, `id`, `moduleName`, `runningId`, `studyExporters`, `studyImporters`, `studyLoadProtocols` |

### What the store does, by category

Only the first of these is what a store is for:

1. **Interface state** — the thirteen fields above.
2. **Pass-through to the state manager** — `add-connector`, `add-resource`, `remove-connector`, `set-active-dataset`, `set-active-resource` forward and nothing else.
3. **Broadcast channel** — around a dozen actions and mutations with empty bodies, existing so components can subscribe ([Store actions vocabulary](AGENTS.md#store-actions-vocabulary), [Store mutations vocabulary](AGENTS.md#store-mutations-vocabulary)).
4. **Settings writes and their persistence** — `set-settings-value` resolves which of the two settings trees owns a field, mirrors user-definable fields into session and local storage, and queues them for the user-settings backend when the host configured one. `AppStore` additionally owns reading the account copy at startup and applying it over the device copy.
5. **Registries** — the `MODULES` and `SERVICES` maps and the three component getters.
6. **Per-module runtime objects and their action sets** — eight module index files, around sixty action names.

### Staging

Ordered by how much store coupling each stage dissolves, not by module. Each stage stands alone and leaves the interface working.

**1. Settings subscriptions off the store.** Landed; the stages below assume it. See [useContext](AGENTS.md#usecontextstore-context--the-universal-composable) for the mechanism they build on.

**2. Property-owner registry and `setPropertyValue`.** The interface half has landed: each module declares the properties it owns, one setter validates and announces every write, and `useContext` reads and watches them by the same name it uses for a settings field ([Module properties](AGENTS.md#module-properties--the-two-owners-behind-one-setter)). What remains is the core half.

- **The core modules are still if-chains.** Each one maps a property name to a resource setter in a hand-written `else if` ladder, and a name that matches nothing falls off the end without a word — so a typo in a property name is silent at both owners. Converting those to registries closes that and gives the chained setter something to report against.
- **Threading `source` needs that conversion first.** `RuntimeResourceModule.setPropertyValue` takes `state` as its fourth argument, so there is nowhere to put a change context without changing every core module. Until then a module property cannot say whether a user made the change, which settings already can.
- **Resource targeting is declared but unexercised.** `setModulePropertyValue` resolves the module's own active resource when no target is given, and no caller passes one.
- The read side is only half collapsed. `addPropertyChangeHandler` now resolves a module property or a settings field in either tree, but resource properties still go through `RESOURCE.onPropertyChange` under the asset's own scope. Folding that in is what finally leaves one watch mechanism.

**3. Module action sets to the bus.** These are deleted rather than ported, which is why the shared boilerplate across the eight module index files should not be factored first — abstracting it would entrench the `'<code>.set-*'` name strings the bus replaces. What should be collapsed is the eight `use<X>Context` wrappers, into one generic `useModuleContext<Resource, Settings>(store, scope, component)`: they are where the Vuex coupling lives, and everything else in them is store-agnostic. Give it a signature that can become `useEegStore()` without a rename.

Fold the rest of the per-module duplication into this stage rather than sweeping eight files twice — the identical `DefaultFooter` getter, the all-empty `resourceLifecycleHooks`, the `setPropertyValue` warning stub, and `applyConfiguration`'s `moduleName` handling. Each pairs with making that member optional on `InterfaceResourceModule`.

**4. Remaining broadcasts.** The empty-bodied actions and mutations, undo/redo, fullscreen and overlay signalling. The bus is ready for all of them under `EventScopes.INTERFACE`; they need event names, and the phase semantics need stating explicitly, because Vuex's `subscribeAction(handler)` shorthand means `before` and at least one subscriber depends on the `after` form ([subscribeAction defaults to before](AGENTS.md#vuex-subscribeactionhandler-defaults-to-before)).

Settings persistence rides along here, and it is the part to move carefully. Device storage and the account mirror both hang off the `set-settings-value` mutation body, so both leave the store when it does. Once they listen for a change event instead, they see every write — including the fifty or so a startup restore produces — and a mirror that writes back what it has just read is worse than a wasted request, because the account copy is shared across the user's machines. The `source` flag from stage 2 is the guard, so persistence must not move before it exists.

**5. Move the state.** Only after 1–4 does the remaining store fit in a per-module Pinia store. The registries in category 5 are lookup tables rather than state and can leave the store at any point.

This is the smallest stage, because the reactivity boundary turns out to coincide with the ownership boundary. Across the whole interface there are 31 reactive reads of `state.APP` — 23 template bindings and 8 in computed properties — spread over `App.vue`, `AppMenubar.vue`, the four view components and `DatasetDialog.vue`. Every one of them reads an interface-owned field, and only four fields are involved: `view`, `uiComponentVisible`, `activeModality` and `isFullscreen`. The other nine interface-owned fields are read only from methods and lifecycle hooks, and core-owned fields are not read reactively anywhere (see [Core runtime mutations do not trigger Vue reactivity](AGENTS.md#core-runtime-mutations-do-not-trigger-vue-reactivity)). Standing up a store for those four fields and rewriting 31 reads is a bounded change in seven files.

### Module shape

A `createResourceModule(spec)` factory rather than a class base. `runtime` is a plain object the action handlers close over directly, and it is cast to `InterfaceResourceModule` rather than typed by it — those casts are what let the untyped `setPropertyValue` through in the first place.

### Constraints that must survive

- **Action name strings are public API.** Components and the host application dispatch `'eeg.set-trend-visible'` and friends by string. Anything generated has to produce byte-identical keys, and that is worth a test asserting the key set per module.
- **Edition trimming depends on per-module static imports.** `setup/registry.ts` and the `epi-trim-registry` plugin in the builder drop unused registrars, and rollup has to resolve a static import before it can tree-shake what the import provides. A factory must therefore take component loaders as arguments and never import them, or every edition pulls in every module's components.
- **`useContext`'s `RESOURCE` is deliberately not reactive.** It is resolved once at `setup()` and stays pointing at that resource for the component's lifetime. Components rely on this: stripping listeners from the outgoing resource, or inspecting its state before fetching from the new one, requires a reference that does not change underfoot. A migration that makes the active resource a reactive ref breaks those teardown paths silently, so the one-shot resolution has to be preserved even where surrounding state becomes reactive.
- **`set-active-resource` carries load-bearing ordering.** The action awaits `disableAllOtherResources`, which blocks on `awaitDeactivation` so a new recording cannot allocate while a previous resource is still rearranging the shared buffer. It then resolves and switches the application view before committing. This is application behaviour parked in an action; wherever it lands, the await has to come with it.

### Open questions

**`load-study-*` is an RPC, not an event.** The action mints a promise, ships `{ resolve, reject }` through the mutation payload, and `DefaultInterface` resolves it from its subscriber. The bus has phases and cancellation but no reply channel. Either it grows a request/response helper, or these three stop being messages and become direct `epicApp.loadStudy()` calls — the interface already holds the application reference, and the indirection buys nothing once the store is not the thing being decoupled from.

### Prerequisite cleanup

A census of dispatch and subscription sites turned up several dead paths, since each one otherwise looks like a channel that has to keep working. The dispatch side is now closed: the unprefixed calls are gone, and [tests/store-vocabulary.test.ts](tests/store-vocabulary.test.ts) scans every literal `dispatch` against the declared action names so another one cannot land silently. What remains:

- **No equivalent guard on the subscriber side.** A `store.subscribe` that matches a mutation type nothing commits is inert in the same way, and that is how the `set-label-value` and unprefixed `set-page-number` subscribers survived — the latter also leaking a subscription per mount, because `mounted` overwrote its unsubscriber. Scanning for it is harder than the dispatch case: a subscriber legitimately matches names declared anywhere, including in a host application.
- The `getSettingsValue` getter has no call sites, and neither do `getSettingForInput` / `getInputForSetting`. Removing them is still the intent; their user-definable check was corrected in the meantime, because four module configs expose the pair on their public config surface and the check refused every field it was meant to admit while comparing two key spaces that never meet. [tests/settings-conversion.test.ts](tests/settings-conversion.test.ts) covers them, and goes away with them.
- The `action:` scope in a control's `reloadOn` list now has no users. Only `OnOffControl` ever implemented it; `ButtonControl` and `DropdownControl` silently ignored the entry. Removing the branch belongs with stage 3, since it is the same `subscribeAction` teardown.

## Dataset navigator with nested resources

The navigator ([src/app/navigator/](src/app/navigator/)) lists a dataset as one flat column of tall items, one per resource, each an outlined button. Three kinds of resource need it to show a resource inside another:

- a recording with media attached to it (a video, a document, a radiology study framed by the radiology view);
- a tab resource, whose subcontexts are the studies its tables link to;
- the composite resource, whose parts are resources of their own.

The intent is a revision rather than an extension of the current item.

- **Borderless, compact rows.** Rows lose the button outline. The shown row is marked by a light background, and other rows by a hover tint. A dataset of a few dozen members fits without scrolling.
- **Nesting through `childResources`.** A child is listed under its parent and nowhere else. The list expands while the parent or one of its children is active; collapsed, the parent shows the number of children it holds.
- **Activating a child.** It sets the parent's `activeChildResource` and activates the parent. The store already picks the view from the active child's modality, so a radiology child mounts the radiology view.
  - This becomes one store action. Today [TabViewer.vue](src/app/modules/tab/components/TabViewer.vue) sets the subcontext and re-dispatches the activation under a `TODO`.
  - The footer breadcrumb's way back clears the child without re-dispatching, so it leaves the child's view showing. It goes through the same action.
  - Opening a child loads and activates its parent first: a radiology study attached to an EEG recording opens with that recording's worker and signal cache set up behind it. The way back is instant for it, and the memory cost is accepted on the grounds that an attachment is opened in its recording's context. A child opened on its own, without its parent, is not supported.
- **One shape for every producer.** An attachment, a subcontext and a composite part differ in where the child comes from, not in how it is listed, so the navigator reads `childResources` and knows none of the three cases. A tab resource's sheets are its `tables`, part of the resource itself, and are not children.
- **Group headers from the module registry.** The current template names six modalities, so radiology and video members get no header.
- **Render only the rows in view.** A thousand-member dataset renders every row today, which is most of a second on the main thread when it opens.

**The landing view.** `DefaultInterface`, shown while no resource is active, is empty today.
- **With no dataset, or an empty one**, it shows a short hint with two actions: open a study, and create a dataset.
- **With a dataset**, it shows a summary and a tree of the dataset, from which any member opens. The summary covers counts per modality, the total recorded duration, the number of child resources, and how many members are activated against only listed. The figures come from what a listing carries, so showing them loads nothing.
- The radiology view's way back (`showDataset` in [wayBack.ts](src/app/modules/rad/wayBack.ts)) lands here.

**Progress.** Children are in place, unreleased. Core lists a study under a parent with `listStudy`, and a parent destroys its children. `set-active-child-resource` opens a child and closes it, and the navigator, the footers' trails, the radiology way back and the tab viewer's subcontexts go through it; a plain `set-active-resource` shows the resource itself. The platform lists attachments as their recording's children. Measured in the full edition on a platform dataset in November 2026: an ultrasound study attached to an EEG recording was listed under it and not as a member, opening it switched to the radiology view with the recording still active, and the recording's trail step showed the EEG again with no worker started. The rows are revised: borderless, the shown one on a light background, and a member with children carries a low disclosure row with their number, which shows or hides them without opening it; opening the member shows them too, and a child's name is indented to the text of that row. A plain row is 2.7rem tall, so a few dozen members fit without scrolling only on a tall screen. Each row's properties lead with the short name of the module registered for its modality, and group headers are those names too, drawn under modality sorting only, since the other schemes group by initial or by member. The navigator mounts only the rows within reach of the viewport: on a dataset of 1032 members it mounts 25 to 34 rows rather than all of them, and opening the dataset takes 0.6 s of long main-thread tasks rather than 1.7 s, the longest 0.3 s rather than 0.8 s. The landing view is next.

## A theme chosen by the resource, not only the view

The theme follows the view: `defaultTheme` on the view's registration, crossfaded on a switch by `switchView` in [src/store/actions.ts](src/store/actions.ts) through the View Transitions API, which fades the page as one layer so every component, shadow root and framed page changes at the same pace. The radiology view is dark and every other view light. A resource that shows radiology inside another view, the planned side-by-side of an NCS recording and its ultrasound study, needs the dark theme in the biosignal view, so a module or a resource should be able to name the theme it is shown in, with the view's default as the fallback, and the switch between two resources of one view should crossfade as a view switch does.

A side pane already has a theme of its own ([src/app/views/sidePane.ts](src/app/views/sidePane.ts)): a radiology study beside an EEG is dark while the EEG stays light, since the theme tokens inherit and a subtree can carry the other theme. A module that wants the two halves in step sets `sidePaneTheme: 'view'`, and the pane then follows the view. What remains is the view's own theme: for an NCS recording beside its ultrasound both halves should be dark, which needs the resource, or its module, to name the theme of the view it is shown in.

## A polysomnography module of its own

A sleep study opens in the EEG viewer, and what it shows differently is a setup presentation: the page lengths it offers, the one it opens on and a time grid that coarsens as the page lengthens. The EEG module looks a recording's presentation up by its setup in `setupPresentations` ([src/app/modules/eeg/presentations.ts](src/app/modules/eeg/presentations.ts)), and holds none of its own. The polysomnography module ([src/app/modules/psg/](src/app/modules/psg/)) holds the study's settings and registers them for `default:psg` with `registerSetupPresentation`, called by the edition registrar that adds the polysomnography importers, so an edition without them carries no sleep-study presentation.

The module has no viewer or controls yet, because the study keeps the `eeg` modality the interface routes by, and the EEG components read the `eeg` settings scope by name. Once the study's interface grows past presentation (the hypnogram, scoring by the epoch, respiratory and limb-movement event views), the resource moves to a `psg` modality with a core runtime whose settings extend the EEG ones, and the EEG components take their context from the active resource rather than a literal scope, so the module can reuse them with settings and controls it owns outright. `setupPresentations` stays, as the way a recording of one setup is shown differently inside a module it shares.

A stereo-EEG recording is presented the same way, for `default:seeg` by [src/app/modules/seeg/](src/app/modules/seeg/), and is why a presentation also names the montage a recording opens on, the sensitivity it opens at with the values offered, and the filter values offered. The EEG components read those through `presentedMontage`, `presentedSensitivity` and `presentedFilterValues` rather than the settings, so a new place that offers a sensitivity or a filter value reads it through them too, or a stereo-EEG recording is offered EEG's values there. The settings dialog still has one EEG section, which is the limit of presentation: a reader cannot keep stereo-EEG preferences of their own apart from EEG's until the module has a settings scope of its own, the same step the polysomnography module waits on.

## The montage editor: what it leaves out

The editor builds EEG montages of the three kinds on a head model and saves them to the browser and the account. Not supported, deliberately:

- **Weights typed by hand.** Core takes a weight for every electrode of an average and of an individual average, and the editor offers equal weights and Hjorth's inverse distance. A field per electrode is the next step, once a use for weights other than those two turns up.
- **Dragging.** Derivations and chains are reordered with buttons, because nothing in the interface supports dragging yet. Dragging would also let a derivation move between chains.
- **Choosing derivations within a base's groups.** A montage built from a base selects whole groups. Choosing single derivations would need the template format to name derivations as well as groups.
- **Other modalities.** Only EEG has electrode positions to draw the head from, so MEG and stereo-EEG montages are not edited. A MEG sensor layout, or a stereo-EEG shaft view with its contacts, would let the same model serve them.
- **Polygraphic signals of the reader's choosing.** The signals offered are the ones the setup's shipped montages show, so a channel of the setup that no shipped montage uses, or a derivation of two such channels, cannot be added. Listing the setup's own non-EEG channels, with a bipolar pairing chosen as for electrodes, would cover them.
- **Keeping a draft when another window takes the slot.** The detachable window asks before the user closes it, but a window replaced by another, such as the analysis tools opening on a signal selection, closes without asking, and a montage being edited goes with it unsaved. Keeping it needs the window host to let an owner refuse a replacement, or the editor to keep its draft for the session when it unmounts.
- **Validation messages in the reader's language.** The problems listed under a montage are core's validator messages, in English. They are worded for a reader, but translating them needs the validator to report codes rather than sentences.

## The channel survey beyond EEG

The survey (AGENTS.md → The channel survey) is built for the EEG viewer only. Its composable and both overlays are in `views/biosignal/`, so another biosignal viewer takes it by wiring the tool, the drag and the column as EegViewer does. Left for later:

- **Accelerometry and EMG.** Accelerometry would want the peak list the FFT tool already finds for it (`peakCount`) rather than one dominant frequency.
- **Cascade montages.** Rows are not channels, so a survey would have to measure the source channel per row.
- **Export.** The measures as CSV or on the clipboard, and the band name beside the frequency.
- **Long ranges.** Measuring runs on the main thread; a range of minutes over a dense montage may stutter while it is dragged, which would move the measuring into a worker.

## A 2D canvas signal plot: a fallback without WebGL, and a choice for a module

Planned 2026-12-03; all six steps are built, with the settings entries and the downsampling to pixels described after them. None of the fallback, a wide trace, the settings entries and a downsampled trace has been tried in a browser. Two needs meet in one plot. A browser can refuse a WebGL context outright (Chrome does for the rest of a session once its GPU process has crashed often enough), and the viewer then draws no signal in any module; the plot logs the refusal and stays blank. And WebGL draws a line one pixel wide on nearly every platform, whatever `lineWidth` is asked for, which is too thin for a nerve conduction sweep read at a glance.

What is there: [CanvasPlot.ts](src/components/plots/biosignal/CanvasPlot.ts) draws the traces a `WebGlPlot` draws on a 2D context. The store's `getBiosignalPlot` getter answers the plot of a renderer through [biosignalPlots.ts](src/store/biosignalPlots.ts); a module asks for the renderer its settings name, which is `auto` for EEG and EMG and `canvas` for NCS and accelerometry unless its configuration or its settings view says otherwise. The EEG, EMG, NCS and accelerometry plot components reach the plot only through the members `BiosignalPlot` declares, and the topography and power spectrum tools read `traces` from the same getter. `PlotTrace` holds its points as x/y pairs in clip space with a colour, opacity, scale, offset, range and colour segments; its one WebGL member is the buffer handle the plot assigns.

Steps, each a commit that leaves the viewer working:

1. **A context that fails is reported, not thrown.** `WebGlPlot` gains a static `isAvailable()` that tries a context on a scratch canvas once and remembers the answer, and its `_createContext` logs and leaves the plot without a context when `getContext` answers null, as every other method already expects. Test: a stubbed `getContext` answering null constructs without throwing.
2. **The trace and the plot types stop naming WebGL.** `BiosignalPlot.addChannel` takes a `BiosignalTrace`, the buffer handle becomes an optional member only the WebGL plot reads, and the four plot components and the two tools hold a `BiosignalPlot`, which names the configuration and the height in sensitivity units the components set. The colour segments, the draw span and the x,y pairs are members of `BiosignalTrace`, so a plot of either kind reads them. `BiosignalTrace` gains an optional `width` in CSS pixels, default 1, which the WebGL plot ignores. No behaviour change.
3. **`CanvasPlot` draws.** `_updateLines` maps each trace's clip-space points to pixels and strokes them, with the same vertical transform as the WebGL plot (sensitivity, polarity, scale and offset, or `rangeTransform` for a range-mode trace), the trace's opacity, its colour segments as separate strokes sharing their boundary point, and `lineWidth` from the trace's `width` times the device pixel ratio. The backing store is sized by the device pixel ratio so a line is sharp on a dense display. `recreate`, `resetWidth` and `resetViewport` redraw. The vertical maths moves to one shared function both plots call, so the two cannot drift; [trace-range.test.ts](tests/trace-range.test.ts) is where its tests are. The cutting of a trace into runs of one colour, by its colour segments and its draw span, is shared the same way in [trace-geometry.ts](src/util/trace-geometry.ts). Strokes are drawn over each other with their alpha, where the WebGL plot multiplies overlapping traces. Test: a recording 2D context asserts the path of a plain trace, a range-mode trace, a segmented trace and a kept variant's opacity.
4. **The getter chooses.** `getBiosignalPlot` takes the renderer a module asks for, `webgl`, `canvas` or `auto` (the default), and keeps one plot per renderer under the runtime's `plots` keys `biosignal` and `biosignal-canvas`. `auto` is WebGL where `isAvailable()` and canvas otherwise, with one warning logged and one notice shown to the user that drawing will be slower. Called with no argument, as the tools call it, it answers the plot the active resource's module draws on. The warning is logged with `announce`, and so reaches the user as a toast. Test: the choice for each of the three values with WebGL present and absent.
5. **A module setting picks the renderer and the width.** `plotRenderer`, `auto` by default, and the `trace.width` every biosignal module's settings already declared, read by the module's plot component when it takes its plot and builds its traces; NCS is the first to offer them in its settings view. A width above 1 with `auto` resolves to canvas, since WebGL cannot honour it. A change of either recreates the module's traces on the plot it now names. The two rules are in [plot-settings.ts](src/util/plot-settings.ts), tested in [plot-settings.test.ts](tests/plot-settings.test.ts); the store's choice of the active module's plot and the components' move from one plot to the other have no test.
6. **A context lost for good falls back.** `_handleContextLost` takes a new context; where the browser gives none, the plot calls the handler the store set on it, WebGL counts as unavailable from then on, and the store dispatches `webgl-plot-lost` on the application state. Every mounted plot component answers by taking the plot its settings name, which for `auto` is now the canvas plot, with the notice of step 4. A module that names `webgl` keeps the plot that draws nothing. Tests in [webgl-plot-context.test.ts](tests/webgl-plot-context.test.ts) cover the plot and the provider; the store's dispatch and the components' answer have none.

Built on top of the six steps:

- **Settings entries.** The settings views of EEG, EMG, NCS and accelerometry offer the renderer, the trace width and the downsampling. The renderer is offered as WebGL, which is `auto` and so keeps the fallback, or the 2D canvas; `webgl` by name is left to a configuration. The width runs from 0.5 to 5 pixels in steps of 0.5 and follows the renderer through a settings field's `requires`: disabled and set back to 1 while the renderer is not the canvas. The default trace width of EEG and accelerometry became one number where it was a value per channel type; a configuration can still give one per type, which the width field does not show. The dialog's handling of `requires` has no test.
- **Downsampling to pixels.** The module setting `downsampleToPixels`, on by default for NCS and accelerometry and off for EEG and EMG, has a trace hold two vertices per device pixel column, the lowest and the highest value on it, where it has more datapoints than that. It applies to either plot and takes the place of the sampling rate limit `downsampleLimit`, which drops samples and with them narrow peaks. [PlotTrace.ts](src/components/plots/biosignal/PlotTrace.ts) does the reduction, tested in [plot-trace.test.ts](tests/plot-trace.test.ts). Whether it should be on by default for EEG and EMG waits for a look at both in a browser, since it changes how every page is drawn.

Left out, deliberately:

- **A measured comparison of the two plots.** With downsampling a canvas page is a few thousand vertices per trace at most, which has not been timed against WebGL while scrolling or in playback.
- **The scalp field map.** [ScalpFieldRenderer.ts](src/components/plots/topography/ScalpFieldRenderer.ts) takes a WebGL context of its own and has no 2D counterpart; without WebGL it logs the refusal and leaves the map blank, where it should say so in place of the map. Built separately.
- **Wide lines in WebGL.** Drawing a line as triangles would give WebGL a width, at the cost of a new shader and a vertex buffer four times the size. Not worth it while the canvas plot covers the views that want a width.

Documentation: the viewer docs describe the plot settings per module, and the EEG page carries the three settings. The EMG, NCS and accelerometry modules have no page there yet; the settings belong on each when it is written.

