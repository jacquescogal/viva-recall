import type { PackageLimits } from '../package/types'
import { SourceError } from './types'

/** R-043, stated to the user next to the From file button: the largest file read. */
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024
/** R-043, stated to the user: the most text one file may hold (one generation run). */
export const MAX_SOURCE_CHARACTERS = 20_000

/** Safety limits for .docx/.pptx archives (not stated next to the button, named in their refusals). */
export const SOURCE_ZIP_LIMITS: PackageLimits = {
  maxCompressedBytes: MAX_SOURCE_BYTES,
  maxUncompressedBytes: 200 * 1024 * 1024,
  maxEntries: 10_000,
  maxCards: 0
}
/** The largest single archive part (the document, a slide, a relationship list) that is unpacked. */
export const MAX_SOURCE_PART_BYTES = 32 * 1024 * 1024

const MB = 1024 * 1024
/** The source reader's JavaScript heap limit in MB (V8's old space): far above what a file within the limits needs. */
export const SOURCE_READER_HEAP_MB = 256
/**
 * The source reader's whole memory limit in MB (its resident size, buffers outside the heap included, such as a PDF's
 * decoded streams): the reader stops itself past it.
 */
export const SOURCE_READER_MEMORY_MB = 1024
/** What the source reader writes to stderr when it stops itself at `SOURCE_READER_MEMORY_MB`. */
export const MEMORY_LIMIT_REACHED = 'source reader: memory limit reached'
/** Time allowed for any source file, however small. */
export const SOURCE_BASE_TIMEOUT_MS = 10_000
/** Extra time per MB of file. */
export const SOURCE_TIMEOUT_MS_PER_MB = 1_000
/** Most time allowed for any source file. */
export const SOURCE_MAX_TIMEOUT_MS = 60_000

/** How long reading a source file of `bytes` may take: 10 s plus 1 s per MB, at most 60 s. */
export const sourceTimeoutMs = (bytes: number): number =>
  Math.min(SOURCE_BASE_TIMEOUT_MS + Math.ceil((Math.max(0, bytes) / MB) * SOURCE_TIMEOUT_MS_PER_MB), SOURCE_MAX_TIMEOUT_MS)

/** "20 MB", "3.4 MB", "1.2 GB". */
export const formatSize = (bytes: number): string =>
  bytes >= 1024 * MB ? `${+(bytes / (1024 * MB)).toFixed(1)} GB` : `${+(bytes / MB).toFixed(1)} MB`

const count = (n: number): string => n.toLocaleString('en')

/** The file itself is over `MAX_SOURCE_BYTES`. */
export const fileTooLarge = (bytes: number): SourceError =>
  new SourceError(
    'too_large',
    `This file is too large to read: it is ${formatSize(bytes)} and the limit is ${formatSize(MAX_SOURCE_BYTES)} per file.`
  )

/** The file's text is over `MAX_SOURCE_CHARACTERS`. */
export const textTooLong = (): SourceError =>
  new SourceError(
    'too_long',
    `This file has too much text: the limit is ${count(MAX_SOURCE_CHARACTERS)} characters per file. Split it into smaller files.`
  )

/** A document archive unpacks to more than the limit. */
export const contentsTooLarge = (type: string, limit: number): SourceError =>
  new SourceError('too_large', `This ${type} file is too large to read: its contents unpack to more than ${formatSize(limit)}.`)

/** A document archive holds more parts than the limit. */
export const tooManyParts = (type: string): SourceError =>
  new SourceError(
    'too_large',
    `This ${type} file is too large to read: it holds more than ${count(SOURCE_ZIP_LIMITS.maxEntries)} parts.`
  )

/** One part of a document archive is over `MAX_SOURCE_PART_BYTES`. */
export const partTooLarge = (type: string): SourceError =>
  new SourceError(
    'too_large',
    `This ${type} file is too large to read: one of its parts unpacks to more than ${formatSize(MAX_SOURCE_PART_BYTES)}.`
  )

/** The reader ran out of `timeoutMs`. */
export const readTimedOut = (timeoutMs: number): SourceError =>
  new SourceError(
    'timeout',
    `Reading this file took too long and was stopped: the time limit for a file this size is ${count(Math.ceil(timeoutMs / 1000))} seconds.`
  )

/** The read was cancelled. */
export const readCancelled = (cause?: unknown): SourceError => new SourceError('cancelled', 'Reading this file was cancelled.', { cause })

/** Nothing to read in the file. */
export const noText = (): SourceError => new SourceError('no_text', 'This file has no text to read.')

/** The file can't be opened or read. */
export const cantOpen = (cause?: unknown): SourceError => new SourceError('io', 'This file can’t be opened.', { cause })

/** The file is a directory, a device or something else that isn't a file. */
export const notAFile = (): SourceError => new SourceError('io', 'This can’t be opened: it isn’t a file.')
