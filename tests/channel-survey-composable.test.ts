/**
 * Unit tests for the channel survey's state: one read at a time, measures of an obsolete read never shown, and a
 * survey cleared while a read is out staying cleared.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest'
import { useChannelSurvey } from '#app/views/biosignal/useChannelSurvey'
import type { SurveyOptions } from '#app/views/biosignal/channelSurvey'

vi.mock('scoped-event-log', () => ({ Log: { debug: vi.fn(), error: vi.fn(), warn: vi.fn() } }))

const FS = 64

/** A segment of `seconds` of a sine of `hz`. */
const sine = (hz: number, seconds: number) => {
    const data = new Float32Array(Math.round(FS*seconds))
    for (let i = 0; i < data.length; i++) {
        data[i] = 50e-6*Math.sin(2*Math.PI*hz*i/FS)
    }
    return data
}

/** A resource of two channels whose reads are answered only when the test says so, each channel at its own rate. */
const fakeResource = () => {
    const channels = [
        { label: 'A', name: 'a', offset: { baseline: 0.75 }, unit: 'uV' },
        { label: 'B', name: 'b', offset: { baseline: 0.25 }, unit: 'uV' },
    ]
    const reads: { range: number[], config: unknown, answer: (hz: number[]) => void }[] = []
    const resource = {
        activeMontage: { channels },
        channels,
        totalDuration: 100,
        visibleChannels: channels,
        getAllSignals: (range: number[], config: unknown) => new Promise(resolve => {
            reads.push({
                config,
                range,
                answer: (hz: number[]) => resolve({
                    signals: hz.map(f => ({ data: sine(f, range[1] - range[0]), samplingRate: FS })),
                }),
            })
        }),
    }
    return { reads, resource }
}

const options = (): SurveyOptions => ({ amplitude: 'peak-to-peak', maxFrequency: 30, minFrequency: 0.5 })
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

describe('useChannelSurvey', () => {
    it('measures every drawn channel with one read exempt from displacement', async () => {
        const { reads, resource } = fakeResource()
        const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
        setSurveyRange(12, 10)
        expect(survey.range).toEqual([10, 12])
        expect(reads).toHaveLength(1)
        expect(reads[0].config).toEqual({ displaceable: false })
        reads[0].answer([6, 10])
        await settle()
        expect(survey.loading).toBe(false)
        expect(survey.rows.map(r => r.label)).toEqual(['A', 'B'])
        expect(survey.rows.map(r => r.frequency)).toEqual([6, 10])
        expect(survey.rows[0].amplitude).toBeCloseTo(100, 0)
        expect(survey.rows[0].unit).toBe('µV')
        expect(survey.rows.map(r => r.baseline)).toEqual([0.75, 0.25])
    })

    it('gives a channel it does not survey a row with no measures', async () => {
        const { reads, resource } = fakeResource()
        const surveyed = ((channel: { name: string }) => channel.name === 'a') as any
        const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test', undefined, surveyed)
        setSurveyRange(10, 12)
        reads[0].answer([6, 10])
        await settle()
        expect(survey.rows.map(r => r.label)).toEqual(['A', 'B'])
        expect(survey.rows[0].frequency).toBe(6)
        expect(survey.rows[1]).toMatchObject({ amplitude: null, band: null, frequency: null, unit: '' })
    })

    it('clamps the range to the recording', () => {
        const { resource } = fakeResource()
        const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
        setSurveyRange(-5, 120)
        expect(survey.range).toEqual([0, 100])
    })

    it('keeps one read out and never shows the measures of one made obsolete while it was out', async () => {
        const { reads, resource } = fakeResource()
        const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
        setSurveyRange(10, 12)
        setSurveyRange(20, 22)
        setSurveyRange(30, 32)
        expect(reads).toHaveLength(1)
        reads[0].answer([6, 6])
        await settle()
        // The first read's measures are for a range no longer surveyed.
        expect(survey.rows).toEqual([])
        expect(survey.loading).toBe(true)
        expect(reads).toHaveLength(2)
        expect(reads[1].range).toEqual([30, 32])
        reads[1].answer([8, 9])
        await settle()
        expect(survey.loading).toBe(false)
        expect(survey.rows.map(r => r.frequency)).toEqual([8, 9])
    })

    it('measures a dragged range once the pointer rests', async () => {
        vi.useFakeTimers()
        try {
            const { reads, resource } = fakeResource()
            const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
            setSurveyRange(10, 11, 'dragging')
            setSurveyRange(10, 12, 'dragging')
            expect(survey.loading).toBe(true)
            expect(reads).toHaveLength(0)
            vi.advanceTimersByTime(200)
            expect(reads).toHaveLength(1)
            expect(reads[0].range).toEqual([10, 12])
        } finally {
            vi.useRealTimers()
        }
    })

    it('stays cleared when a read answers after the survey was cleared', async () => {
        const { reads, resource } = fakeResource()
        const { survey, clearSurvey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
        setSurveyRange(10, 12)
        clearSurvey()
        reads[0].answer([6, 6])
        await settle()
        expect(survey.range).toBeNull()
        expect(survey.rows).toEqual([])
        expect(survey.loading).toBe(false)
        expect(reads).toHaveLength(1)
    })

    it('shows each row in the colour given for its channel, and follows a change of it', async () => {
        const { reads, resource } = fakeResource()
        let colors: Record<string, string | null> = { a: 'red', b: null }
        const { survey, refreshSurveyRows, setSurveyRange } = useChannelSurvey(
            resource as any, options, 'test', (chan) => colors[chan.name],
        )
        setSurveyRange(10, 12)
        reads[0].answer([6, 10])
        await settle()
        expect(survey.rows.map(r => r.color)).toEqual(['red', null])
        colors = { a: 'blue', b: 'green' }
        refreshSurveyRows()
        expect(survey.rows.map(r => r.color)).toEqual(['blue', 'green'])
        // The rows were only recoloured, not measured again.
        expect(reads).toHaveLength(1)
    })

    it('shows a channel the read has no signal for without measures', async () => {
        const { reads, resource } = fakeResource()
        const { survey, setSurveyRange } = useChannelSurvey(resource as any, options, 'test')
        setSurveyRange(10, 12)
        reads[0].answer([6])
        await settle()
        expect(survey.rows[1]).toMatchObject({ amplitude: null, frequency: null, label: 'B' })
    })
})
