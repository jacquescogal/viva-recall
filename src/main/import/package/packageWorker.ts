/**
 * Worker-thread entry for a deck package import session (built as its own entry, out/main/packageWorker.js).
 *
 * `PackageSession` (session.ts) runs every step of an import that touches the untrusted package here, never on the
 * main thread: reading it (`readPackage`, which itself starts the collection reader process and the zstd worker),
 * checking its images, planning it, replaying its history, and reading its images again for storing. The read
 * contents and image checks stay here between requests, so re-planning never reads the package again.
 *
 * Requests arrive one at a time. `cancel` aborts the running request's signal (which kills the collection reader and
 * stops any decode); the main thread terminates this worker if it doesn't answer in time.
 */
import { parentPort } from 'node:worker_threads'
import type { MediaMime } from '@shared/media'
import type { PackageImportOptions, PackageImportPlan } from '@shared/types'
import type { ExistingCards } from '../plan'
import { inspectPackageMedia, readPlannedImage, type PackageImage, type PackageImages } from './media'
import { buildPackagePlan } from './plan'
import { preparePackageImport, type PackageSchedule, type PreparedPackageImport } from './prepare'
import { readPackage } from './readPackage'
import { PackageError, type PackageContents, type PackageLimits } from './types'

export type ToPackageWorker =
  | { type: 'open'; id: number; path: string; limits?: Partial<PackageLimits>; tempDir?: string; mediaBudgetMs?: number }
  | { type: 'plan'; id: number; options: PackageImportOptions; existing: ExistingCards }
  | { type: 'prepare'; id: number; options: PackageImportOptions; existing: ExistingCards; schedule: PackageSchedule }
  | { type: 'readImage'; id: number; image: PackageImage }
  | { type: 'previewImage'; id: number; hash: string }
  | { type: 'cancel'; id: number }

export type FromPackageWorker =
  | { type: 'result'; id: number; value: unknown }
  | { type: 'error'; id: number; code: string | null; message: string }
  /** The collection reader process started (pid) or the read that started it has settled (null). */
  | { type: 'reader'; pid: number | null }

/** A checked image's bytes and type, for a preview before anything is stored. */
export interface PreviewImage {
  mime: MediaMime
  bytes: Uint8Array
}

/** The preview: the plan without its cards and images. */
export function previewOf(plan: PackageImportPlan & { cards?: unknown; images?: unknown; createdAt?: unknown; schedulerVersion?: unknown }): PackageImportPlan {
  const { cards: _c, images: _i, createdAt: _a, schedulerVersion: _s, ...preview } = plan
  return preview
}

if (parentPort) {
  const port = parentPort
  const post = (m: FromPackageWorker, transfer: ArrayBuffer[] = []): void => port.postMessage(m, transfer)
  let contents: PackageContents | null = null
  let images: PackageImages | null = null
  const running = new Map<number, AbortController>()

  const loaded = (): { contents: PackageContents; images: PackageImages } => {
    if (!contents || !images) throw new Error('No deck package is open')
    return { contents, images }
  }

  const handle = async (m: Exclude<ToPackageWorker, { type: 'cancel' }>, signal: AbortSignal): Promise<{ value: unknown; transfer?: ArrayBuffer[] }> => {
    if (m.type === 'open') {
      try {
        const c = await readPackage(m.path, m.limits, { signal, tempDir: m.tempDir, onReaderStart: (pid) => post({ type: 'reader', pid }) })
        images = await inspectPackageMedia(c, { signal, budgetMs: m.mediaBudgetMs })
        contents = c
      } finally {
        post({ type: 'reader', pid: null })
      }
      return { value: null }
    }
    if (m.type === 'plan') {
      const l = loaded()
      return { value: previewOf(buildPackagePlan(l.contents, m.options, m.existing, l.images)) }
    }
    if (m.type === 'prepare') {
      const l = loaded()
      const prepared: PreparedPackageImport = preparePackageImport(buildPackagePlan(l.contents, m.options, m.existing, l.images), m.schedule)
      return { value: prepared }
    }
    // A copy that owns its buffer, so it can be transferred.
    const owned = (bytes: Uint8Array): Uint8Array => (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice())
    if (m.type === 'previewImage') {
      const l = loaded()
      let image: PackageImage | undefined
      for (const info of l.images.values()) if (info.ok && info.hash === m.hash) image = info
      if (!image) return { value: null }
      const bytes = owned(await readPlannedImage(l.contents, image, { signal }))
      return { value: { mime: image.mime, bytes } satisfies PreviewImage, transfer: [bytes.buffer as ArrayBuffer] }
    }
    const own = owned(await readPlannedImage(loaded().contents, m.image, { signal }))
    return { value: own, transfer: [own.buffer as ArrayBuffer] }
  }

  let queue = Promise.resolve()
  port.on('message', (m: ToPackageWorker) => {
    if (m.type === 'cancel') {
      running.get(m.id)?.abort(new Error('cancelled'))
      return
    }
    const controller = new AbortController()
    running.set(m.id, controller)
    queue = queue.then(async () => {
      try {
        const { value, transfer } = await handle(m, controller.signal)
        post({ type: 'result', id: m.id, value }, transfer)
      } catch (e) {
        post({
          type: 'error',
          id: m.id,
          code: e instanceof PackageError ? e.code : null,
          message: e instanceof Error ? e.message : String(e)
        })
      } finally {
        running.delete(m.id)
      }
    })
  })
}
