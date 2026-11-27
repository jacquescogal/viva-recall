import { mkdtemp, open, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isObject, parseJson } from './collection'
import { cancelled, collectionTimeoutMs, readCollectionInChild } from './readCollectionInChild'
import {
  damaged,
  DEFAULT_PACKAGE_LIMITS,
  PackageError,
  tempUnwritable,
  type PackageContents,
  type PackageLimits,
  type PackageMedia
} from './types'
import { extractEntry, readDirectory, readEntry, type ZipDirectory, type ZipEntry } from './zip'

/** The later older-format collection; preferred when present. */
export const COLLECTION_21 = 'collection.anki21'
/** The newer-format collection, not readable yet. Packages holding it also hold a placeholder `collection.anki2`. */
export const COLLECTION_21B = 'collection.anki21b'
/** The original older-format collection. */
export const COLLECTION_2 = 'collection.anki2'
/** The media list: JSON mapping index entry names ("0", "1", ...) to filenames. */
export const MEDIA_LIST = 'media'

/** Largest media list read; a real one is a few bytes per media file. */
export const MAX_MEDIA_LIST_BYTES = 16 * 1024 * 1024

/** Prefix of each read's temporary folder. */
export const TEMP_PREFIX = 'vr-package-'
/** A temporary folder older than this was left behind (by a crash, say) and is removed. */
export const STALE_TEMP_MS = 24 * 60 * 60 * 1000

export interface ReadPackageOptions {
  /** Folder to create the temporary collection folder in; defaults to the OS temp folder. */
  tempDir?: string
  /** Time limit for reading the collection; defaults to `collectionTimeoutMs` of its size. */
  collectionTimeoutMs?: number
  /** Called with the process id of the collection reader once it has started. */
  onReaderStart?: (pid: number) => void
  /** Aborting stops the read (killing the collection reader) and rejects with a `cancelled` `PackageError`. */
  signal?: AbortSignal
}

/**
 * Reads a deck package (.apkg) in the older format. Refuses, with a `PackageError` whose message can be shown to the
 * user, anything over `limits` (merged over `DEFAULT_PACKAGE_LIMITS`), a file that isn't a zip, a package with no
 * collection, a package in the newer format and a damaged package; a file-system failure is an `io` error, and an
 * aborted `signal` a `cancelled` one. Other errors (a broken build, say) are not the package's and pass unchanged.
 *
 * The collection is copied into a fresh temporary folder and read in a separate process (readCollectionInChild.ts)
 * that is killed if it runs out of time; the folder is removed before this returns or throws. Media bytes stay in
 * the package until `PackageMedia.read()` is called. Nothing is written to the study database.
 */
export async function readPackage(
  path: string,
  limits: Partial<PackageLimits> = {},
  options: ReadPackageOptions = {}
): Promise<PackageContents> {
  const lim: PackageLimits = { ...DEFAULT_PACKAGE_LIMITS, ...limits }
  const { signal } = options
  const checkAborted = (): void => {
    if (signal?.aborted) throw cancelled(signal.reason)
  }
  checkAborted()
  const tempRoot = options.tempDir ?? tmpdir()
  await sweepStalePackageTemp(tempRoot)
  const dir = await readDirectory(path, lim)

  const later = dir.entries.get(COLLECTION_21)
  if (!later && dir.entries.has(COLLECTION_21B)) {
    throw new PackageError(
      'newer_format',
      'This deck package (.apkg) uses a newer package format that can’t be imported yet. If the app that made it can ' +
        'export in the older format for older versions, export it that way and try again.'
    )
  }
  const collection = later ?? dir.entries.get(COLLECTION_2)
  if (!collection) throw new PackageError('no_collection', 'This deck package (.apkg) has no card collection inside it.')

  const { media, missingMedia } = await readMediaList(dir)
  checkAborted()

  const temp = await mkdtemp(join(tempRoot, TEMP_PREFIX)).catch((e: unknown) => {
    throw tempUnwritable(e)
  })
  try {
    const file = join(temp, 'collection.db')
    await copyEntry(dir, collection, file, checkAborted)
    const data = await readCollectionInChild(file, lim.maxCards, {
      timeoutMs: options.collectionTimeoutMs ?? collectionTimeoutMs(collection.size),
      onStart: options.onReaderStart,
      signal
    })
    return { format: 'legacy', ...data, media, missingMedia }
  } finally {
    await removeQuietly(temp)
  }
}

/**
 * Streams `entry` into a new file at `file`, calling `checkAborted` before each chunk. A failed write (a full disk,
 * say) is an `io` error.
 */
async function copyEntry(dir: ZipDirectory, entry: ZipEntry, file: string, checkAborted: () => void): Promise<void> {
  const out = await open(file, 'wx').catch((e: unknown) => {
    throw tempUnwritable(e)
  })
  try {
    await extractEntry(dir, entry, async (chunk) => {
      checkAborted()
      try {
        let done = 0
        while (done < chunk.length) done += (await out.write(chunk, done, chunk.length - done)).bytesWritten
      } catch (e) {
        throw tempUnwritable(e)
      }
    })
  } finally {
    await out.close().catch(() => undefined)
  }
}

/** Removes a temporary folder; a failure is logged, never thrown, so it can't hide the read's result or error. */
async function removeQuietly(folder: string): Promise<void> {
  try {
    await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  } catch (e) {
    console.error('Could not remove a deck package’s temporary folder:', folder, (e as Error).message)
  }
}

/**
 * Removes `vr-package-*` folders in `folder` last changed more than `maxAgeMs` ago: ones a crash or a failed
 * removal left behind. Best effort; never throws. Called at the start of every `readPackage`.
 */
export async function sweepStalePackageTemp(folder: string = tmpdir(), maxAgeMs = STALE_TEMP_MS): Promise<void> {
  let names: string[]
  try {
    names = (await readdir(folder)).filter((n) => n.startsWith(TEMP_PREFIX))
  } catch {
    return
  }
  const cutoff = Date.now() - maxAgeMs
  for (const name of names) {
    const path = join(folder, name)
    try {
      const s = await stat(path)
      if (s.isDirectory() && s.mtimeMs < cutoff) await removeQuietly(path)
    } catch {
      // Gone already, or not ours to read.
    }
  }
}

async function readMediaList(dir: ZipDirectory): Promise<Pick<PackageContents, 'media' | 'missingMedia'>> {
  const media: PackageMedia[] = []
  const missingMedia: string[] = []
  const entry = dir.entries.get(MEDIA_LIST)
  if (!entry) return { media, missingMedia }
  if (entry.size > MAX_MEDIA_LIST_BYTES) throw damaged('its media list is too large')
  const list = parseJson(new TextDecoder().decode(await readEntry(dir, entry)), 'media list')
  if (!isObject(list)) throw damaged('its media list can’t be read')
  for (const [index, name] of Object.entries(list)) {
    // Only numeric index entries: the map can't point a reader at the collection or any other entry.
    if (!/^\d+$/.test(index) || typeof name !== 'string') continue
    const data = dir.entries.get(index)
    if (!data) {
      missingMedia.push(name)
      continue
    }
    media.push({ index, name, size: data.size, read: () => readEntry(dir, data) })
  }
  return { media, missingMedia }
}
