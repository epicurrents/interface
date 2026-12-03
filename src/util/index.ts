/**
 * Epicurrents Interface utilities.
 * @package    epicurrents/interface
 * @copyright  2024 Sampsa Lohi
 * @license    Apache-2.0
 */

import {
    defineAsyncComponent,
    type AsyncComponentLoader,
    type ComponentOptionsBase,
    type ComponentPublicInstance,
} from 'vue'
import EmptyComponent from './components/EmptyComponent.vue'
import ErrorComponent from './components/ErrorComponent.vue'
import LoadingComponent from './components/LoadingComponent.vue'
import waDirective from './wa-directive'
export { installKeyGuard, keyEventOwnedByControl, OWNS_KEYS_ATTRIBUTE } from './key-guard'
export { modulePlotRenderer, traceColumnsFor, traceWidthFor, WEBGL_PLOT_LOST_EVENT } from './plot-settings'
export type { ModulePlotSettings, TraceWidthSetting } from './plot-settings'
export { steppedSensitivity } from './sensitivity'
export { traceRange } from './trace-range'
import type { SignalPolarity } from '@epicurrents/core/types'
import type { LoadingComponentProps } from '../types/interface'

export { waDirective }

/**
 * Value indicating that no pointer button is being pressed at the moment.
 */
export const NO_POINTER_BUTTON_DOWN = -1

/**
 * Direction that a rendering surface's vertical coordinates grow in.
 * - `up` = towards the top of the screen (WebGL clip space, CSS `bottom`).
 * - `down` = towards the bottom of the screen (SVG, canvas).
 */
export type VerticalAxis = 'up' | 'down'

/**
 * Resolve the factor that a raw signal sample must be multiplied by before it is scaled into the
 * coordinates of a surface whose vertical axis grows towards `axis`.
 *
 * Display polarity is stated against an upward-growing axis — `-1` means negative up, the clinical
 * default for EEG — so a surface that grows downwards needs the opposite sign. Leaving that
 * inversion to the call site is what let the SVG tools draw their traces mirrored relative to the
 * WebGL plot: every quantity in the computation looks right, and only the axis convention differs.
 *
 * @param channelPolarity - Polarity of the individual channel, `0` (or undefined) to use the default.
 * @param defaultPolarity - Display polarity of the active modality, from its settings.
 * @param axis - Direction the target coordinate system's vertical axis grows in.
 * @returns `1` or `-1`, ready to be multiplied with a sample value.
 */
export const resolveDisplayPolarity = (
    channelPolarity: SignalPolarity | undefined,
    defaultPolarity: -1 | 1,
    axis: VerticalAxis
): -1 | 1 => {
    // A modality whose settings declare no display polarity falls through both values; positive up
    // is the neutral choice, and it keeps the factor a number rather than letting `undefined`
    // through to multiply a sample into NaN.
    const polarity = channelPolarity || defaultPolarity || 1
    return axis === 'down' ? (polarity === 1 ? -1 : 1) : polarity
}

/**
 * Map a point in recording time onto the canvas column that represents it.
 *
 * The counterpart of {@link timeSpanToPixels}, which resolves its edges through this function so a
 * marker at a given time lands on the same column as the edge of a span at that same time.
 *
 * @param time - Position in seconds from the start of the recording.
 * @param pxPerSecond - Canvas columns per second of recording.
 * @returns The canvas column, as an integer.
 */
export const timeToPixel = (time: number, pxPerSecond: number): number => {
    return Math.round(time*pxPerSecond)
}

/**
 * Map a span of recording time onto the canvas columns that represent it.
 *
 * Both edges are resolved independently and the width is derived from them, rather than the origin
 * and the duration each being rounded on their own. A span's extent on screen follows from where
 * its two edges fall and not from its duration alone, so rounding the width in its own right lets
 * two drawings of the same range disagree by a column, and lets spans that meet in time fall short
 * of each other or overlap on screen.
 *
 * The width is never less than one column, so a span too brief to fill one still marks where it is
 * instead of disappearing.
 *
 * @param start - Start of the span in seconds from the start of the recording.
 * @param duration - Length of the span in seconds; zero yields a single column at `start`.
 * @param pxPerSecond - Canvas columns per second of recording.
 * @returns Canvas columns as `{ x, width }`, spanning `x` up to but not including `x + width`.
 */
export const timeSpanToPixels = (
    start: number,
    duration: number,
    pxPerSecond: number
): { x: number, width: number } => {
    const x = timeToPixel(start, pxPerSecond)
    return { x, width: Math.max(timeToPixel(start + duration, pxPerSecond) - x, 1) }
}

/**
 * Load an asynchronous Vue component, displaying a temporary component until loading is complete.
 * @param loader - The import function of the component to load.
 * @param props - Loading component properties (optional, NYI).
 * @return Placeholder component that is replaced by the requested component.
 */
export const loadAsyncComponent = (loader: () => Promise<unknown> | null, _props?: LoadingComponentProps) => {
    return loader ? defineAsyncComponent({
        // the loader function
        loader: loader as AsyncComponentLoader<
                            new () => ComponentPublicInstance<
                                {}, {}, {}, {}, {}, {}, {}, {},
                                false,
                                ComponentOptionsBase<
                                    any, any, any, any, any, any, any, any, any, {}, {}, string, {}
                                >, {}, {}
                            >
                        >,
        // A component to use while the async component is loading.
        loadingComponent: LoadingComponent,
        // Delay before showing the loading component. Default: 200ms.
        delay: 200,
        // A component to use if the load fails.
        errorComponent: ErrorComponent,
        // The error component will be displayed if a timeout is provided and exceeded. Default: Infinity.
        timeout: 3000,
    }) : EmptyComponent
}
type TouchCallback = (event: TouchEvent) => void
type TouchOptions = {
    /** Swipe gestures to trigger. */
    gestures: ('left' | 'right' | 'up' | 'down' | 'tap')[]
    /** Minimum pixel distance to trigger a swipe action. */
    threshold: number
}
/**
 * Use touch gestures on a touchable `element`.
 * @param element - HTML element to listen to touch events from.
 * @param options - Gesture options (optional).
 * @returns A set of methods to add touch event listeners.
 * @privateRemarks
 * Modified from https://stackoverflow.com/a/73404480 to my needs.
 */
export const useTouchGestures = (
    element: HTMLElement,
    options: TouchOptions = {
        gestures: ['left', 'right', 'up', 'down', 'tap'],
        threshold: 25,
    }
) => {
    let touchStartX = 0
    let touchEndX = 0
    let touchStartY = 0
    let touchEndY = 0
    // Add event listeners for recording the starting and ending positions of the touch event.
    // This implementation only chesks for the difference between the starting and ending positions, but a future
    // improvement could track the movement and react to ongoing touch events.
    element.addEventListener(
        'touchstart',
        (event) => {
            touchStartX = event.changedTouches[0].screenX
            touchStartY = event.changedTouches[0].screenY
        },
        false
    )
    element.addEventListener(
        'touchend',
        (event) => {
            touchEndX = event.changedTouches[0].screenX
            touchEndY = event.changedTouches[0].screenY
            handleGesture(event)
        },
        false
    )
    /** Callbacks for swipe left actions. */
    const onSwipeLeft: TouchCallback[] = []
    /** Callbacks for swipe right actions. */
    const onSwipeRight: TouchCallback[] = []
    /** Callbacks for swipe up actions. */
    const onSwipeUp: TouchCallback[] = []
    /** Callbacks for swipe down actions. */
    const onSwipeDown: TouchCallback[] = []
    /** Callbacks for tap actions. */
    const onTap: TouchCallback[] = []

    const addCallback = (cbks: TouchCallback[], callback: TouchCallback) => {
        cbks.push(callback)
    }

    const handleGesture = (event: TouchEvent) => {
        const gs = options.gestures
        const th = options.threshold
        // Left swipe.
        if (gs.includes('left') && touchEndX < touchStartX && (Math.abs(touchStartY - touchEndY)) < th) {
            onSwipeLeft.forEach(callback => callback(event))
        }
        // Right swipe.
        if (gs.includes('right') && touchEndX > touchStartX && (Math.abs(touchStartY - touchEndY)) < th) {
            onSwipeRight.forEach(callback => callback(event))
        }
        // Up swipe.
        if (gs.includes('up') && touchEndY < touchStartY && (Math.abs(touchStartX - touchEndX)) < th) {
            onSwipeUp.forEach(callback => callback(event))
        }
        // Down swipe.
        if (gs.includes('down') && touchEndY > touchStartY && (Math.abs(touchStartX - touchEndX)) < th) {
            onSwipeDown.forEach(callback => callback(event))
        }
        // Tap.
        if (gs.includes('tap') && touchEndY === touchStartY) {
            onTap.forEach(callback => callback(event))
        }
    }
    return {
        /** Add a swipe left callback. */
        onSwipeLeft: (callback: TouchCallback) => addCallback(onSwipeLeft, callback),
        /** Add a swipe right callback. */
        onSwipeRight: (callback: TouchCallback) => addCallback(onSwipeRight, callback),
        /** Add a swipe up callback. */
        onSwipeUp: (callback: TouchCallback) => addCallback(onSwipeUp, callback),
        /** Add a swipe down callback. */
        onSwipeDown: (callback: TouchCallback) => addCallback(onSwipeDown, callback),
        /** Add a tap callback. */
        onTap: (callback: TouchCallback) => addCallback(onTap, callback),
    }
}
