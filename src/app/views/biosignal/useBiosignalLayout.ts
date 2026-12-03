/**
 * Composable for signal-plot layout calculations shared across all biosignal
 * viewers. Absorbs the former useBiosignalViewerComputed and adds the full
 * resize/px-per-second pipeline.
 *
 * Design contract:
 *   plotDimensions[0] = viewerSize[0] - xOffset
 *   plotDimensions[1] = viewerSize[1] - yOffset
 *   pxPerSecond = plotDimensions[0] / secPerPage  (or cmPerSec formula)
 *   visibleRange = (plotDimensions[0] - sidebarWidth - coverWidth) / pxPerSecond,
 *                  the sidebar's width counted only while it is open
 *
 * The sidebar is NEVER included in xOffset — it overlays the signal area and
 * is accounted for only in visibleRange (navigation) and by the overlay clip.
 * Anything else laid over the plot's right end (coverWidth) is counted the same way.
 *
 * xOffset defaults to borderWidth.left + borderWidth.right when not provided,
 * which is correct for NCS. EEG passes yAxisWidth; EMG passes ref(0).
 *
 * navigatorHeight is passed as a writable ref by viewers that have a
 * resizable navigator strip (EEG, EMG). NCS omits it; its yOffset defaults
 * to borderWidth.top + borderWidth.bottom.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { computed, ref } from 'vue'
import { settingsColorToRgba } from '@epicurrents/core/util'
import type { ComputedRef, Ref } from 'vue'
import type { SettingsColor } from '@epicurrents/core/types'

type BorderSide = { show?: boolean, width?: number } | undefined
type LayoutSettings = {
    border: {
        bottom?: BorderSide
        left?: BorderSide
        right?: BorderSide
        top?: BorderSide
    }
    trace: {
        selections: { color: SettingsColor }
    }
}

export function useBiosignalLayout (
    settings: LayoutSettings,
    viewerSize: Ref<number[]>,
    secPerPage: Ref<number>,
    sidebarOpen: Ref<string | null>,
    sidebarWidth: Ref<number>,
    /** Template refs used to gate resizeElements — pass the plot and navigator refs. */
    readyRefs: { plot: Ref<unknown>, navigator?: Ref<unknown> },
    cursors: Ref<{ updateCursors(): void } | undefined | null>,
    xOffset?: Ref<number> | ComputedRef<number>,
    navigatorHeight?: Ref<number>,
    /** EEG-only: used when secPerPage is 0 and timebase is expressed as cm/s. */
    cmPerSec?: Ref<number>,
    /** EEG-only: getter for store screenPPI (avoids passing the whole store). */
    screenPPI?: () => number,
    /** Width in pixels of anything laid over the plot's right end inside it. */
    coverWidth?: Ref<number> | ComputedRef<number>,
) {
    // ── Border / selection styles (absorbs useBiosignalViewerComputed) ────────

    const borderWidth = computed(() => {
        const side = (s: BorderSide) => s !== undefined && s.show !== false
        return {
            bottom: side(settings.border.bottom) ? settings.border.bottom?.width ?? 0 : 0,
            left:   side(settings.border.left)   ? settings.border.left?.width   ?? 0 : 0,
            right:  side(settings.border.right)  ? settings.border.right?.width  ?? 0 : 0,
            top:    side(settings.border.top)    ? settings.border.top?.width    ?? 0 : 0,
        }
    })

    const selectionStyles = computed(() => [
        `background-color:${settingsColorToRgba(settings.trace.selections.color)}`,
        `cursor:pointer`,
    ].join(';'))

    // ── Resolved offsets ──────────────────────────────────────────────────────

    const resolvedXOffset = xOffset
        ?? computed(() => borderWidth.value.left + borderWidth.value.right)

    const resolvedYOffset = navigatorHeight
        ?? computed(() => borderWidth.value.top + borderWidth.value.bottom)

    // ── Layout state ──────────────────────────────────────────────────────────

    const plotDimensions = ref([0, 0])
    const pxPerSecond = ref(0)

    const visibleRange = computed(() => {
        if (!pxPerSecond.value) {
            return 0
        }
        const covered = (sidebarOpen.value !== null ? sidebarWidth.value : 0) + (coverWidth?.value ?? 0)
        return Math.max(0, plotDimensions.value[0] - covered) / pxPerSecond.value
    })

    // The full page duration in seconds — the explicit secPerPage when set, otherwise derived
    // from the plot width. Guards pxPerSecond=0, which is transient on a fresh mount (e.g. when
    // switching to a different modality remounts the viewer before its layout is measured) while
    // plotDimensions is already non-zero. Without the guard the division yields Infinity, which
    // flows into the plot's trace length and throws `Invalid typed array length: Infinity`.
    const viewRange = computed(() => {
        if (secPerPage.value) {
            return secPerPage.value
        }
        if (!pxPerSecond.value) {
            return 0
        }
        return plotDimensions.value[0] / pxPerSecond.value
    })

    // ── Methods ───────────────────────────────────────────────────────────────

    function resizeElements () {
        if (!readyRefs.plot.value || (readyRefs.navigator && !readyRefs.navigator.value)) {
            return
        }
        // Bail until viewerSize is actually measured — otherwise plotDimensions
        // becomes negative (subtracting xOffset/yOffset from 0) and the
        // downstream `Math.max(0, plotDimensions[0])` clamps pxPerSecond to 0.
        // The ResizeObserver on the host element will fire once it has a real
        // size and trigger the viewerSize watcher, which calls back into here.
        if (!viewerSize.value[0] || !viewerSize.value[1]) {
            return
        }
        const newPlotW = viewerSize.value[0] - resolvedXOffset.value
        const newPlotH = viewerSize.value[1] - resolvedYOffset.value
        const horizontalChanged = plotDimensions.value[0] !== newPlotW
        plotDimensions.value = [newPlotW, newPlotH]
        cursors.value?.updateCursors()
        // Recompute pxPerSecond only when its actual dependency changed.
        // In cmPerSec mode pxPerSecond is dimension-independent and is updated
        // by separate triggers (cmPerSec / screenPPI mutations); calling it
        // here would be misleading even though Vue would no-op the same-value
        // write to the primitive ref.
        if (secPerPage.value && horizontalChanged) {
            calculatePxPerSecond()
        }
    }

    function calculatePxPerSecond () {
        if (secPerPage.value) {
            pxPerSecond.value = Math.max(0, plotDimensions.value[0]) / secPerPage.value
        } else if (cmPerSec?.value && screenPPI) {
            pxPerSecond.value = (screenPPI() / 2.54) * cmPerSec.value
        }
    }

    /**
     * Timestamp (performance.now()) until which `handleNavigatorResize` should ignore incoming
     * resize events. Used to suppress the wa-split-panel ↔ navigatorHeight feedback loop that
     * happens around programmatic updates: setting `navigatorHeight` causes wa-split-panel to
     * emit `wa-reposition` with intermediate / stale `offsetHeight` values during its layout
     * transition, which would otherwise be written back into `navigatorHeight` and ping-pong.
     */
    let suppressResizeUntil = 0
    function suppressResizeFor (durationMs: number) {
        suppressResizeUntil = performance.now() + durationMs
    }
    function handleNavigatorResize (value: { start: number, end: number }) {
        const current = navigatorHeight?.value ?? 0
        const next = value.end
        if (performance.now() < suppressResizeUntil) {
            return
        }
        // Reject non-finite or non-positive values. wa-split-panel can transiently report
        // NaN/Infinity (e.g. during initial connectedCallback before the host element is
        // laid out and size=0) or 0/negative (user dragged the divider past the min clamp
        // — the CSS clamp keeps the displayed slot at min, but the internal positionInPixels
        // is unclamped). Letting either propagate into navigatorHeight breaks the plot
        // dimensions computation (`plotDimensions[1] = viewerSize - navigatorHeight`).
        if (!Number.isFinite(next) || next <= 0) {
            return
        }
        // Ignore sub-pixel oscillations only. `SplitPanelView.handleDividerMove` reads the
        // wa-split-panel's `positionInPixels` directly (authoritative live value, not the
        // post-event-pre-render `offsetHeight`), so the value we receive matches what
        // wa-split-panel actually stored. Float-precision round-trips (size → percentage →
        // size) can still produce sub-pixel deltas, but real user drags move by at least one
        // whole pixel per event, so a sub-pixel threshold filters echoes without blocking the
        // smallest legitimate drag step.
        if (Math.abs(next - current) < 0.5) {
            return
        }
        if (navigatorHeight) {
            navigatorHeight.value = next
        }
        resizeElements()
    }

    function handleSidebarResize (value: { start: number, end: number }) {
        sidebarWidth.value = value.end
        resizeElements()
    }

    return {
        borderWidth,
        calculatePxPerSecond,
        handleNavigatorResize,
        handleSidebarResize,
        plotDimensions,
        pxPerSecond,
        resizeElements,
        selectionStyles,
        suppressResizeFor,
        viewRange,
        visibleRange,
    }
}
