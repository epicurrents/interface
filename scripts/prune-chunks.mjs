/**
 * Remove the shared chunks a dist build no longer emits.
 *
 * The dist build keeps `emptyOutDir` off, because `dist/` also holds the declarations, workers and public files that
 * other steps write there. Chunk names carry a content hash, so without pruning every rebuild leaves the previous
 * chunks beside the new ones, and they would ship in the package (`files` publishes `dist/*`). Only the Vite build
 * writes `chunks/`, so whatever there is not in the bundle just written is stale. Pruning runs after the write, so a
 * failed build leaves the previous entries with their chunks.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** The output folder the dist build writes its shared chunks to, relative to `dist/`. */
export const CHUNK_DIR = 'chunks'

/**
 * Delete every file under the chunk folder that is not one of the kept bundle files.
 * @param {string} outDir - The build's output directory.
 * @param {Iterable<string>} bundleFiles - Every file name of the bundle just written, relative to `outDir`.
 * @returns {string[]} The removed files, relative to `outDir`.
 */
export function pruneChunks (outDir, bundleFiles) {
    const keep = new Set(bundleFiles)
    const removed = []
    let entries
    try {
        entries = readdirSync(join(outDir, CHUNK_DIR), { recursive: true, withFileTypes: true })
    } catch {
        return removed
    }
    for (const entry of entries) {
        if (!entry.isFile()) {
            continue
        }
        const file = join(entry.parentPath, entry.name).slice(outDir.length + 1).split('\\').join('/')
        if (!keep.has(file)) {
            rmSync(join(outDir, file))
            removed.push(file)
        }
    }
    return removed
}

/**
 * A Vite plugin that prunes stale chunks once the bundle is written.
 * @returns {import('vite').Plugin}
 */
export function pruneChunksPlugin () {
    return {
        name: 'epicurrents:prune-chunks',
        apply: 'build',
        writeBundle (options, bundle) {
            if (!options.dir) {
                return
            }
            const removed = pruneChunks(options.dir, Object.keys(bundle))
            if (removed.length) {
                this.info(`removed ${removed.length} stale chunk${removed.length === 1 ? '' : 's'}`)
            }
        },
    }
}
