import { describe, expect, it } from 'vitest'
import { rangeTransform, traceVerticalTransform } from '../src/util/trace-geometry'
import { traceRange } from '../src/util/trace-range'

const offset = { baseline: 0.3, bottom: 0.2, top: 0.4 }
/** Where `value` is drawn under `range`, as a fraction of the plot height from its bottom. */
const drawnAt = (range: Parameters<typeof rangeTransform>[0], value: number) => {
    const [scale, shift] = rangeTransform(range)
    return (scale*value + shift + 1)/2
}

describe('range mode', () => {
    it('draws a channel without a display range by sensitivity', () => {
        expect(traceRange({ displayRange: null, offset })).toBeNull()
        expect(traceRange({ offset } as never)).toBeNull()
        expect(traceRange({ displayRange: [5, 5], offset })).toBeNull()
    })

    it('spans the band of the channel with its range, lower value at the bottom', () => {
        const range = traceRange({ displayRange: [50, 100], offset })!
        expect(range).toEqual({ bottom: 0.2, top: 0.4, values: [50, 100] })
        expect(drawnAt(range, 50)).toBeCloseTo(0.2, 10)
        expect(drawnAt(range, 100)).toBeCloseTo(0.4, 10)
        expect(drawnAt(range, 75)).toBeCloseTo(0.3, 10)
    })

    it('places a range that is not centred on zero, as an ECG one is', () => {
        // An ECG in volts with more room above the isoelectric line than below it.
        const range = traceRange({ displayRange: [-0.5e-3, 1.5e-3], offset })!
        expect(drawnAt(range, 0)).toBeCloseTo(0.25, 10)
        expect(drawnAt(range, 1.5e-3)).toBeCloseTo(0.4, 10)
    })
})

describe('the vertical transform of a trace', () => {
    const bySensitivity = { offset: 0.25, polarity: 1 as const, range: null, scale: 0, sensitivity: 100 }

    it('draws by sensitivity around the offset of the trace', () => {
        // A plot ten units high: 100 per unit is a tenth of its height, a fifth of the two units of clip space.
        const [scale, shift] = traceVerticalTransform(bySensitivity, 10)
        expect(scale*100).toBeCloseTo(0.2, 10)
        expect(shift).toBeCloseTo(-0.5, 10)
    })

    it('applies the scale exponent and the polarity', () => {
        const [scale] = traceVerticalTransform({ ...bySensitivity, polarity: -1, scale: 3 }, 10)
        expect(scale*0.1).toBeCloseTo(-0.2, 10)
    })

    it('draws a trace with a range by the range alone', () => {
        const range = traceRange({ displayRange: [50, 100], offset })!
        expect(traceVerticalTransform({ ...bySensitivity, polarity: -1, range }, 10)).toEqual(rangeTransform(range))
    })
})
