/**
 * The images a deck package's notes reference, checked and hashed before an import is planned, so planned text holds
 * real `media:<hash>` references (see `src/shared/richText.ts`). Only images some note field names are read, one at a
 * time; an image over MEDIA_MAX_BYTES by its declared size is not read at all.
 */
import { createHash } from 'node:crypto'
import { MEDIA_MAX_BYTES, sniffImage, type MediaMime } from '@shared/media'
import { imageSources } from '../clean'
import { cancelled } from './readCollectionInChild'
import { PackageError, type PackageContents, type PackageMedia } from './types'

/** Longest field converted, in UTF-16 code units (about 1 MB of text); a longer one makes its note invalid. */
export const PACKAGE_FIELD_MAX_CHARS = 1_000_000

/** Why a referenced image is left out of an import. */
export type PackageImageSkip = 'tooLarge' | 'unsupported' | 'damaged' | 'missing'

/** A referenced image that can be stored: the package entry to read again at import, and what its bytes are. */
export interface PackageImage {
  /** The package's filename for it. */
  name: string
  /** `PackageMedia.index` of its entry. */
  index: string
  bytes: number
  hash: string
  mime: MediaMime
}

export type PackageImageInfo = ({ ok: true } & PackageImage) | { ok: false; reason: PackageImageSkip }

/** By image source as fields write it (entity-decoded `src`). */
export type PackageImages = Map<string, PackageImageInfo>

/**
 * The package media an image source names: the file of exactly that name, else of its URL-decoded name (fields may
 * percent-encode names, e.g. `a%20b.png`). Undefined when the package has neither.
 */
export function findPackageMedia(byName: Map<string, PackageMedia>, src: string): PackageMedia | undefined {
  const exact = byName.get(src)
  if (exact) return exact
  try {
    const decoded = decodeURIComponent(src)
    return decoded === src ? undefined : byName.get(decoded)
  } catch {
    return undefined
  }
}

const MB = 1024 * 1024
/** Media read time allowed for any package: 30 s. */
export const MEDIA_BUDGET_BASE_MS = 30_000
/** Extra media read time per 8 MB of listed media. */
export const MEDIA_BUDGET_MS_PER_8MB = 1_000
/** Most media read time for any package: 10 minutes. */
export const MEDIA_BUDGET_MAX_MS = 10 * 60_000

/** The overall time all image reads of one check may take, by the media's total listed size: 30 s plus 1 s per 8 MB, at most 10 min. */
export const mediaBudgetMs = (listedBytes: number): number =>
  Math.min(MEDIA_BUDGET_BASE_MS + Math.ceil(Math.max(0, listedBytes) / (8 * MB)) * MEDIA_BUDGET_MS_PER_8MB, MEDIA_BUDGET_MAX_MS)

/** The media reads of one check outlasted their overall budget. */
export const mediaTooSlow = (): PackageError =>
  new PackageError('unsupported', 'This deck package (.apkg) can’t be imported: its images take too long to read.')

export interface MediaCheckOptions {
  /** Aborting stops the check (and the read in progress) with a `cancelled` error. */
  signal?: AbortSignal
  /** Overall time for every read of the check; defaults to `mediaBudgetMs` of the package's listed media sizes. */
  budgetMs?: number
}

/**
 * Runs `fn` with a signal that aborts when `options.signal` does or when the budget runs out; a run past the budget
 * rejects with `mediaTooSlow()`, an aborted one with a `cancelled` error.
 */
export async function withMediaBudget<T>(budgetMs: number, signal: AbortSignal | undefined, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, budgetMs)
  const onAbort = (): void => controller.abort(signal?.reason)
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  try {
    if (controller.signal.aborted && !timedOut) throw cancelled(signal?.reason)
    // Settles at the abort even if a read in progress doesn't notice it.
    const stopped = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true }))
    stopped.catch(() => undefined)
    return await Promise.race([fn(controller.signal), stopped])
  } catch (e) {
    if (timedOut) throw mediaTooSlow()
    if (signal?.aborted) throw cancelled(signal.reason)
    throw e
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * Checks every image the package's non-cloze notes reference in any field up to PACKAGE_FIELD_MAX_CHARS, mapped or
 * not, so changing a mapping in the preview never needs a re-read: left out when missing from the package, over
 * MEDIA_MAX_BYTES (by its listed size, before reading, or by its bytes), not a PNG, JPEG, GIF or WebP by its bytes, or
 * damaged; otherwise hashed with SHA-256. Each media entry is read at most once. Rejects with the reader's
 * `PackageError` when the package can no longer be read (`io`), with a `cancelled` one when `signal` aborts, and with
 * `mediaTooSlow()` when the reads together outlast `budgetMs`.
 */
export async function inspectPackageMedia(contents: PackageContents, options: MediaCheckOptions = {}): Promise<PackageImages> {
  const budget = options.budgetMs ?? mediaBudgetMs(contents.media.reduce((n, m) => n + (Number.isFinite(m.size) ? m.size : 0), 0))
  return withMediaBudget(budget, options.signal, (signal) => inspectWithin(contents, signal))
}

async function inspectWithin(contents: PackageContents, signal: AbortSignal): Promise<PackageImages> {
  const byName = new Map<string, PackageMedia>()
  for (const m of contents.media) if (!byName.has(m.name)) byName.set(m.name, m)
  const byIndex = new Map<string, PackageImageInfo>()
  const out: PackageImages = new Map()
  const options = { signal }
  // Cloze notes aren't imported, so their images aren't read.
  const clozeTypes = new Set(contents.noteTypes.filter((nt) => nt.isCloze).map((nt) => nt.id))
  for (const note of contents.notes) {
    if (clozeTypes.has(note.noteTypeId)) continue
    for (const field of note.fields) {
      // A field over the cap makes its note invalid if mapped, so its images are never needed.
      if (field.length > PACKAGE_FIELD_MAX_CHARS) continue
      for (const src of imageSources(field)) {
        if (out.has(src)) continue
        if (options.signal.aborted) throw cancelled(options.signal.reason)
        const media = findPackageMedia(byName, src)
        if (!media) {
          out.set(src, { ok: false, reason: 'missing' })
          continue
        }
        let info = byIndex.get(media.index)
        if (!info) {
          info = await inspect(media, options.signal)
          byIndex.set(media.index, info)
        }
        out.set(src, info)
      }
    }
  }
  // An abort during the last read still cancels.
  if (options.signal.aborted) throw cancelled(options.signal.reason)
  return out
}

async function inspect(media: PackageMedia, signal: AbortSignal): Promise<PackageImageInfo> {
  // By the listed size, before reading: read() holds the whole file in memory.
  if (!(media.size <= MEDIA_MAX_BYTES)) return { ok: false, reason: 'tooLarge' }
  let bytes: Uint8Array
  try {
    bytes = await media.read({ signal })
  } catch (e) {
    if (e instanceof PackageError && e.code === 'damaged') return { ok: false, reason: 'damaged' }
    throw e
  }
  if (bytes.byteLength > MEDIA_MAX_BYTES) return { ok: false, reason: 'tooLarge' }
  const mime = sniffImage(bytes)
  if (!mime) return { ok: false, reason: 'unsupported' }
  const hash = createHash('sha256').update(bytes).digest('hex')
  return { ok: true, name: media.name, index: media.index, bytes: bytes.byteLength, hash, mime }
}

/** A planned image that no longer reads as it did when it was checked. */
export const imageChanged = (): PackageError =>
  new PackageError('damaged', 'This deck package (.apkg) changed since it was checked: one of its images no longer matches. Open it again.')

/**
 * Reads a planned image again for storing: the package media at `image.index`, refused (with `imageChanged()`)
 * without reading it when its listed size is over MEDIA_MAX_BYTES or isn't the checked size, and after reading when
 * its bytes don't hash to `image.hash`. A damaged entry is `imageChanged()` too; `io` and `cancelled` pass on.
 */
export async function readPlannedImage(contents: PackageContents, image: PackageImage, options: { signal?: AbortSignal } = {}): Promise<Uint8Array> {
  const media = contents.media.find((m) => m.index === image.index)
  if (!media || !(media.size <= MEDIA_MAX_BYTES) || media.size !== image.bytes) throw imageChanged()
  let bytes: Uint8Array
  try {
    bytes = await media.read({ signal: options.signal })
  } catch (e) {
    if (e instanceof PackageError && e.code === 'damaged') throw imageChanged()
    throw e
  }
  if (options.signal?.aborted) throw cancelled(options.signal.reason)
  if (bytes.byteLength !== image.bytes || createHash('sha256').update(bytes).digest('hex') !== image.hash) throw imageChanged()
  return bytes
}
