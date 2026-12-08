/**
 * The interruption overlay of the trend strips covers what the strip drew in a gap: the band is cleared and then
 * painted, so a translucent interruption colour does not let a trend reaching into the gap show through.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it } from 'vitest'
import { paintGaps } from '../src/app/modules/eeg/trends/gapOverlay'

/** A drawing context that records its calls. */
const recorder = () => {
    const calls = [] as string[]
    const ctx = {
        clearRect: (x: number, y: number, w: number, h: number) => {
            calls.push(`clear ${x} ${y} ${w} ${h}`)
        },
        fillRect: (x: number, y: number, w: number, h: number) => {
            calls.push(`fill ${x} ${y} ${w} ${h} ${ctx.fillStyle}`)
        },
        fillStyle: '' as string | CanvasGradient | CanvasPattern,
    }
    return { calls, ctx }
}

describe('the trend gap overlay', () => {
    it('clears each gap before painting it', () => {
        const { calls, ctx } = recorder()
        paintGaps(ctx, [{ start: 10, duration: 5 }, { start: 30.2, duration: 0.01 }], 2, 4, 54, 'rgba(0,0,0,0.1)')
        expect(calls).toEqual([
            'clear 20 4 10 50',
            'fill 20 4 10 50 rgba(0,0,0,0.1)',
            'clear 60 4 1 50',
            'fill 60 4 1 50 rgba(0,0,0,0.1)',
        ])
    })

    it('paints nothing in a band with no height', () => {
        const { calls, ctx } = recorder()
        paintGaps(ctx, [{ start: 10, duration: 5 }], 2, 10, 10, 'grey')
        expect(calls).toEqual([])
    })
})
