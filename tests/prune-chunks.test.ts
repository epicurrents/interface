/**
 * The dist build removes the shared chunks it no longer emits, and nothing else in `dist/`.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pruneChunks } from '#root/scripts/prune-chunks.mjs'

describe('pruneChunks', () => {
    let outDir: string
    const write = (file: string) => {
        const path = join(outDir, file)
        mkdirSync(join(path, '..'), { recursive: true })
        writeFileSync(path, '')
    }
    beforeEach(() => {
        outDir = mkdtempSync(join(tmpdir(), 'prune-chunks-'))
    })
    afterEach(() => {
        rmSync(outDir, { force: true, recursive: true })
    })

    it('removes a chunk the bundle no longer holds and keeps the ones it does', () => {
        write('chunks/shared-new.js')
        write('chunks/shared-old.js')
        write('index.js')
        const removed = pruneChunks(outDir, ['index.js', 'chunks/shared-new.js'])
        expect(removed).toEqual(['chunks/shared-old.js'])
        expect(existsSync(join(outDir, 'chunks/shared-new.js'))).toBe(true)
        expect(existsSync(join(outDir, 'chunks/shared-old.js'))).toBe(false)
    })

    it('leaves files outside the chunk folder alone', () => {
        write('chunks/shared-old.js')
        write('index.d.ts')
        write('workers/montage.js')
        write('favicon.svg')
        pruneChunks(outDir, [])
        expect(existsSync(join(outDir, 'index.d.ts'))).toBe(true)
        expect(existsSync(join(outDir, 'workers/montage.js'))).toBe(true)
        expect(existsSync(join(outDir, 'favicon.svg'))).toBe(true)
    })

    it('does nothing when there is no chunk folder', () => {
        expect(pruneChunks(outDir, [])).toEqual([])
    })
})
