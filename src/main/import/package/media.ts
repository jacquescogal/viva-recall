/**
 * The images a deck package's notes reference, checked and hashed before an import is planned, so planned text holds
 * real `media:<hash>` references (see `src/shared/richText.ts`). Only images some note field names are read, one at a
 * time; an image over MEDIA_MAX_BYTES by its declared size is not read at all.
 */
import { createHash } from 'node:crypto'
import { MEDIA_MAX_BYTES, sniffImage, type MediaMime } from '@shared/media'
import { imageSources } from '../clean'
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

/**
 * Checks every image the package's non-cloze notes reference in any field up to PACKAGE_FIELD_MAX_CHARS, mapped or
 * not, so changing a mapping in the preview never needs a re-read: left out when missing from the package, over
 * MEDIA_MAX_BYTES, not a PNG, JPEG, GIF or WebP by its bytes, or damaged; otherwise hashed with SHA-256. Each media
 * entry is read at most once. Rejects with the reader's `PackageError` when the package can no longer be read (`io`),
 * and with a `cancelled` one when `signal` aborts.
 */
export async function inspectPackageMedia(contents: PackageContents, options: { signal?: AbortSignal } = {}): Promise<PackageImages> {
  const byName = new Map<string, PackageMedia>()
  for (const m of contents.media) if (!byName.has(m.name)) byName.set(m.name, m)
  const byIndex = new Map<string, PackageImageInfo>()
  const out: PackageImages = new Map()
  const cancelled = () => new PackageError('cancelled', 'Reading this deck package (.apkg) was cancelled.', { cause: options.signal?.reason })
  // Cloze notes aren't imported, so their images aren't read.
  const clozeTypes = new Set(contents.noteTypes.filter((nt) => nt.isCloze).map((nt) => nt.id))
  for (const note of contents.notes) {
    if (clozeTypes.has(note.noteTypeId)) continue
    for (const field of note.fields) {
      // A field over the cap makes its note invalid if mapped, so its images are never needed.
      if (field.length > PACKAGE_FIELD_MAX_CHARS) continue
      for (const src of imageSources(field)) {
        if (out.has(src)) continue
        if (options.signal?.aborted) throw cancelled()
        const media = findPackageMedia(byName, src)
        if (!media) {
          out.set(src, { ok: false, reason: 'missing' })
          continue
        }
        let info = byIndex.get(media.index)
        if (!info) {
          info = await inspect(media)
          byIndex.set(media.index, info)
        }
        out.set(src, info)
      }
    }
  }
  // An abort during the last read still cancels.
  if (options.signal?.aborted) throw cancelled()
  return out
}

async function inspect(media: PackageMedia): Promise<PackageImageInfo> {
  if (media.size > MEDIA_MAX_BYTES) return { ok: false, reason: 'tooLarge' }
  let bytes: Uint8Array
  try {
    bytes = await media.read()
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
