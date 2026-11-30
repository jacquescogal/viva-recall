import { createHash } from 'node:crypto'
import { mkdtemp, open, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isObject, parseJson } from './collection'
import { bytesField, fields, protoString, ProtobufError, readMessage, varintField } from './protobuf'
import { cancelled, collectionTimeoutMs, readCollectionInChild } from './readCollectionInChild'
import {
  damaged,
  DEFAULT_PACKAGE_LIMITS,
  PackageError,
  tempUnwritable,
  type CollectionFormat,
  type MediaReadOptions,
  type PackageContents,
  type PackageLimits,
  type PackageMedia
} from './types'
import { contentsTooLarge, extractEntry, readDirectory, readEntry, type ZipDirectory, type ZipEntry } from './zip'
import { ZstdDecoder, type DecodeOptions } from './zstdDecoder'

/** The later older-format collection; preferred when present. */
export const COLLECTION_21 = 'collection.anki21'
/**
 * The newer-format collection (Zstandard-compressed); preferred over both older-format ones. Packages holding it also
 * hold a placeholder `collection.anki2` for older readers.
 */
export const COLLECTION_21B = 'collection.anki21b'
/** The original older-format collection. */
export const COLLECTION_2 = 'collection.anki2'
/**
 * The media list. Older format: JSON mapping index entry names ("0", "1", ...) to filenames. Newer format: a
 * Zstandard-compressed protobuf list of media entries, each file's index entry being its position in the list.
 */
export const MEDIA_LIST = 'media'
/** Package information (protobuf): the package version. Older packages may not have it. */
export const PACKAGE_META = 'meta'
/** The latest package version this reader knows: 1 and 2 are older-format packages, 3 the newer format. */
export const LATEST_PACKAGE_VERSION = 3
/** Largest package information read; a real one is a few bytes. */
const MAX_META_BYTES = 64 * 1024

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
  /** Time limit for each Zstandard decode of a newer-format package; defaults to `decodeTimeoutMs` of its output cap. */
  decodeTimeoutMs?: number
  /** Called with the thread id of each Zstandard decoding worker when it starts, and when it has exited. */
  onDecodeWorker?: { start?: (threadId: number) => void; exit?: (threadId: number) => void }
}

/**
 * Reads a deck package (.apkg) in the older or the newer format. Refuses, with a `PackageError` whose message can be
 * shown to the user, anything over `limits` (merged over `DEFAULT_PACKAGE_LIMITS`), a file that isn't a zip, a
 * package with no collection, a package version later than the newer format and a damaged package; a file-system
 * failure is an `io` error, and an aborted `signal` a `cancelled` one. Other errors (a broken build, say) are not the
 * package's and pass unchanged.
 *
 * The collection is copied (for the newer format, decompressed within the uncompressed limit) into a fresh temporary
 * folder and read in a separate process (readCollectionInChild.ts) that is killed if it runs out of time; the folder
 * is removed before this returns or throws. Media bytes stay in the package until `PackageMedia.read()` is called.
 * Nothing is written to the study database.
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

  await checkPackageVersion(dir)
  const newer = dir.entries.get(COLLECTION_21B)
  const collection = newer ?? dir.entries.get(COLLECTION_21) ?? dir.entries.get(COLLECTION_2)
  if (!collection) throw new PackageError('no_collection', 'This deck package (.apkg) has no card collection inside it.')
  const format: CollectionFormat = newer ? 'newer' : 'legacy'

  // Every Zstandard decode runs in this decoder's worker thread: the media list and the collection here, the media
  // files later. It is closed if the read fails, and otherwise stops by itself once idle.
  const decoder = format === 'newer' ? new ZstdDecoder(options.decodeTimeoutMs) : null
  if (decoder) {
    decoder.onWorkerStart = options.onDecodeWorker?.start
    decoder.onWorkerExit = options.onDecodeWorker?.exit
  }
  try {
    const { media, missingMedia, mediaBytes } = decoder ? await readNewerMediaList(dir, lim, decoder, signal) : await readMediaList(dir)
    checkAborted()

    const temp = await mkdtemp(join(tempRoot, TEMP_PREFIX)).catch((e: unknown) => {
      throw tempUnwritable(e)
    })
    try {
      const file = join(temp, 'collection.db')
      // The newer collection is decompressed within what the uncompressed limit leaves after the media.
      const size = await copyEntry(
        dir,
        collection,
        file,
        checkAborted,
        decoder
          ? { decoder, maxOutput: lim.maxUncompressedBytes - mediaBytes, tooLarge: () => contentsTooLarge(lim.maxUncompressedBytes), signal }
          : undefined
      )
      const data = await readCollectionInChild(file, lim.maxCards, {
        // The time limit grows with the collection file as it is read: decompressed, for the newer format.
        timeoutMs: options.collectionTimeoutMs ?? collectionTimeoutMs(size),
        onStart: options.onReaderStart,
        signal,
        format
      })
      return { format, ...data, media, missingMedia }
    } finally {
      await removeQuietly(temp)
    }
  } catch (e) {
    decoder?.close()
    throw e
  }
}

/**
 * Streams `entry` into a new file at `file`, calling `checkAborted` before each chunk, and returns the bytes written.
 * With `decompress`, the entry is a Zstandard stream decompressed on the way and stopped with `tooLarge()` as soon
 * as it produces more than `maxOutput` bytes. A failed write (a full disk, say) is an `io` error.
 */
async function copyEntry(
  dir: ZipDirectory,
  entry: ZipEntry,
  file: string,
  checkAborted: () => void,
  decompress?: Pick<DecodeOptions, 'maxOutput' | 'tooLarge' | 'signal'> & { decoder: ZstdDecoder }
): Promise<number> {
  const out = await open(file, 'wx').catch((e: unknown) => {
    throw tempUnwritable(e)
  })
  const write = async (chunk: Uint8Array): Promise<void> => {
    checkAborted()
    try {
      let done = 0
      while (done < chunk.length) done += (await out.write(chunk, done, chunk.length - done)).bytesWritten
    } catch (e) {
      throw tempUnwritable(e)
    }
  }
  try {
    if (!decompress) {
      await extractEntry(dir, entry, write)
      return entry.size
    }
    const { decoder, ...rest } = decompress
    return await decoder.decode(
      { ...rest, what: 'its card collection can’t be unpacked' },
      (push) =>
        extractEntry(dir, entry, async (chunk) => {
          checkAborted()
          await push(chunk)
        }),
      write
    )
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

type MediaList = Pick<PackageContents, 'media' | 'missingMedia'> & {
  /** Sum of the media files' uncompressed sizes. */
  mediaBytes: number
}

/** Refuses a package whose package information names a version later than `LATEST_PACKAGE_VERSION`. */
async function checkPackageVersion(dir: ZipDirectory): Promise<void> {
  const entry = dir.entries.get(PACKAGE_META)
  if (!entry) return
  const unreadable = (cause?: unknown): PackageError => damaged('its package information can’t be read', cause)
  if (entry.size > MAX_META_BYTES) throw unreadable()
  const bytes = await readEntry(dir, entry)
  let version: number
  try {
    version = varintField(readMessage(bytes), 1)
  } catch (e) {
    throw unreadable(e)
  }
  if (version > LATEST_PACKAGE_VERSION) {
    throw new PackageError(
      'newer_format',
      'This deck package (.apkg) uses a newer package format than this app can read. If the app that made it can ' +
        'export for older versions, export it that way and try again.'
    )
  }
}

/**
 * Reads the newer format's media list: Zstandard-compressed (at most `MAX_MEDIA_LIST_BYTES` once decompressed)
 * protobuf `MediaEntries { repeated MediaEntry entries = 1 }` with `MediaEntry { string name = 1; uint32 size = 2;
 * bytes sha1 = 3; optional uint32 legacy_zip_filename = 255 }`. A media file's index entry is its legacy zip name if
 * it has one, else its position in the list. Refuses more entries than `maxEntries` and listed sizes over the
 * uncompressed limit in total.
 */
async function readNewerMediaList(
  dir: ZipDirectory,
  limits: PackageLimits,
  decoder: ZstdDecoder,
  signal: AbortSignal | undefined
): Promise<MediaList> {
  const media: PackageMedia[] = []
  const missingMedia: string[] = []
  const entry = dir.entries.get(MEDIA_LIST)
  if (!entry) return { media, missingMedia, mediaBytes: 0 }
  const tooLarge = (): PackageError => damaged('its media list is too large')
  if (entry.size > MAX_MEDIA_LIST_BYTES) throw tooLarge()
  const bytes = await decoder.decodeBytes(await readEntry(dir, entry), {
    maxOutput: MAX_MEDIA_LIST_BYTES,
    tooLarge,
    what: 'its media list can’t be unpacked',
    signal
  })
  let mediaBytes = 0
  try {
    let position = 0
    for (const f of fields(bytes)) {
      if (f.field !== 1) continue
      if (f.wire !== 2) throw new ProtobufError('media entry is not a message')
      if (position >= limits.maxEntries) {
        throw new PackageError(
          'too_many_entries',
          `This deck package (.apkg) lists too many media files to import: more than ${limits.maxEntries.toLocaleString('en')}.`
        )
      }
      const m = readMessage(f.value)
      const nameBytes = bytesField(m, 1)
      const name = nameBytes ? protoString(nameBytes) : ''
      const size = varintField(m, 2)
      const sha1 = bytesField(m, 3)
      const index = String(m.some((x) => x.field === 255) ? varintField(m, 255) : position)
      position++
      mediaBytes += size
      if (mediaBytes > limits.maxUncompressedBytes) throw contentsTooLarge(limits.maxUncompressedBytes)
      const data = dir.entries.get(index)
      if (!data) {
        missingMedia.push(name)
        continue
      }
      media.push({ index, name, size, read: (o) => readNewerMedia(dir, decoder, data, size, sha1?.slice(), o) })
    }
  } catch (e) {
    if (e instanceof PackageError) throw e
    throw damaged('its media list can’t be read', e)
  }
  return { media, missingMedia, mediaBytes }
}

/** One newer-format media file: decompressed within its listed size, which it must match, and its SHA-1 checked. */
async function readNewerMedia(
  dir: ZipDirectory,
  decoder: ZstdDecoder,
  entry: ZipEntry,
  size: number,
  sha1: Uint8Array | undefined,
  { signal, timeoutMs }: MediaReadOptions = {}
): Promise<Uint8Array> {
  const bytes = await decoder.decodeBytes(await readEntry(dir, entry, abortCheck(signal)), {
    maxOutput: size,
    tooLarge: () => damaged('a media file inside it unpacks to more than its listed size'),
    what: 'a media file inside it can’t be unpacked',
    signal,
    timeoutMs
  })
  if (bytes.length !== size) throw damaged('a media file inside it is shorter than its listed size')
  if (sha1 && sha1.length > 0 && !createHash('sha1').update(bytes).digest().equals(sha1)) {
    throw damaged('a media file inside it fails its checksum')
  }
  return bytes
}

/** A check that throws a `cancelled` error once `signal` has aborted; undefined without a signal. */
function abortCheck(signal: AbortSignal | undefined): (() => void) | undefined {
  return signal
    ? () => {
        if (signal.aborted) throw cancelled(signal.reason)
      }
    : undefined
}

async function readMediaList(dir: ZipDirectory): Promise<MediaList> {
  const media: PackageMedia[] = []
  const missingMedia: string[] = []
  const entry = dir.entries.get(MEDIA_LIST)
  if (!entry) return { media, missingMedia, mediaBytes: 0 }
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
    media.push({ index, name, size: data.size, read: (o) => readEntry(dir, data, abortCheck(o?.signal)) })
  }
  return { media, missingMedia, mediaBytes: 0 }
}
