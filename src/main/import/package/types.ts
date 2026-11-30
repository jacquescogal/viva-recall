/**
 * Types for reading a deck package (.apkg).
 *
 * `readPackage` turns an untrusted package into a `PackageContents`: plain data read from the package's
 * collection, plus lazy readers for its media. Everything here is read-only data straight from the package; ids,
 * codes and strings are as the package stores them (fields still hold the package's own HTML markup), so
 * converting them into the app's cards is the import planner's job.
 *
 * All ids are the package's integer ids (in practice millisecond timestamps), kept as JavaScript numbers. They are
 * unique within their own kind only.
 */

/** A note type (the package calls these "models"). */
export interface PackageNoteType {
  /** Note type id; notes refer to it as `PackageNote.noteTypeId`. */
  id: number
  name: string
  /** True for cloze note types (the package's `type` 1); false for standard ones (`type` 0). */
  isCloze: boolean
  /** Field names in field order; `PackageNote.fields[i]` is the value of `fieldNames[i]`. */
  fieldNames: string[]
  /** Number of card templates. A standard note makes one card per template; a cloze note type has one template. */
  templateCount: number
  /**
   * The card templates in ordinal order; `PackageCard.ord` indexes this for standard note types. `front`/`back` are
   * the template's question and answer formats (`{{Field}}` placeholders, `{{FrontSide}}`, `{{cloze:Field}}` ...).
   */
  templates: { name: string; front: string; back: string }[]
}

/** A deck. */
export interface PackageDeck {
  id: number
  /** Full name with `::` between levels, e.g. `Languages::French::Verbs`. Parent decks are listed separately. */
  name: string
  /** True for a filtered (dynamic) deck, whose cards' home deck is `PackageCard.originalDeckId`. */
  filtered: boolean
}

/** A note: one set of field values, from which one or more cards are made. */
export interface PackageNote {
  id: number
  /** The package's globally unique note id string; stable across exports of the same note. */
  guid: string
  /** `PackageNoteType.id` of this note's type (may name a note type that is missing from a damaged package). */
  noteTypeId: number
  /** Field values in field order (the stored values split on the 0x1f separator), still in the package's markup. */
  fields: string[]
  /** Tags, split on whitespace, empty strings dropped, in stored order. */
  tags: string[]
}

/** A card. */
export interface PackageCard {
  id: number
  /** `PackageNote.id` of the card's note. */
  noteId: number
  /** `PackageDeck.id` of the deck the card is in now (a filtered deck while it is borrowed by one). */
  deckId: number
  /** Home deck id while the card is in a filtered deck, else 0. The deck to import into is `originalDeckId || deckId`. */
  originalDeckId: number
  /**
   * Template ordinal for standard note types (index into `PackageNoteType.templates`), or the cloze number minus 1
   * for cloze note types (`ord` 0 is `{{c1::...}}`).
   */
  ord: number
  /**
   * Scheduling queue: -3 buried by the user, -2 buried as a sibling, -1 suspended, 0 new, 1 learning,
   * 2 review, 3 learning across days, 4 preview.
   */
  queue: number
  /** Card type: 0 new, 1 learning, 2 review, 3 relearning. */
  type: number
  /**
   * Current interval: days when positive (review cards), seconds when negative (learning cards, in some versions),
   * 0 for new cards. With `due`, `reps` and `lapses` this lets a review card with no review log be scheduled.
   */
  ivl: number
  /**
   * When the card is due; the unit depends on `type`: new cards hold a position in the new queue, learning and
   * relearning cards a Unix time in seconds, review cards a day number counted from `PackageContents.createdAt`.
   */
  due: number
  /** Number of reviews. */
  reps: number
  /** Number of times the card went from review back to relearning. */
  lapses: number
}

/** One review of a card. */
export interface PackageReview {
  /** When the review happened, in milliseconds since the Unix epoch (also the entry's id). */
  id: number
  /** `PackageCard.id` of the reviewed card (may name a card that has since been deleted). */
  cardId: number
  /**
   * Answer button. Review entries (`type` 1) and every entry made under scheduler v2 or later use 1 again, 2 hard,
   * 3 good, 4 easy. Learning and relearning entries (`type` 0 and 2) made under scheduler v1 use 1 again, 2 good,
   * 3 easy. `PackageContents.schedulerVersion` is the collection's version now, so entries from before an upgrade
   * may still be v1 ones. 0 means the entry is not an answer (a manual change) and must not be replayed.
   */
  ease: number
  /**
   * Review type: 0 learning, 1 review, 2 relearning, 3 filtered (cram), 4 manual reschedule. Other values (for
   * example 5, rescheduled) are not answers and must not be replayed.
   */
  type: number
  /** Time taken to answer, in milliseconds. */
  time: number
}

export interface MediaReadOptions {
  /** Aborting stops the read (between zip chunks, or by stopping its decompression) with a `cancelled` error. */
  signal?: AbortSignal
  /**
   * Time limit for decompressing a newer-format media file; defaults to the read's `decodeTimeoutMs` (tests give one
   * read a short limit without giving it to the package's other decodes).
   */
  timeoutMs?: number
}

/** One media file of the package, read only on demand. */
export interface PackageMedia {
  /**
   * The zip entry holding the bytes: the media list's numeric key (`"0"`, `"1"`, ...), or in the newer format the
   * media file's position in the media list. Media is reachable only through these index entries.
   */
  index: string
  /**
   * The filename notes refer to it by (e.g. in `<img src="...">`). Untrusted: it may contain `/`, `..` or anything
   * else, so never use it as a path.
   */
  name: string
  /** Uncompressed size in bytes, as the package declares it (`read()` refuses to return more, or less). */
  size: number
  /**
   * Reads the bytes into memory, bounded by `size` and checked against the entry's CRC-32 (and, in the newer format,
   * decompressed and checked against the media list's SHA-1 when it gives one). Each call reopens the
   * package file; nothing is written to disk. Rejects with a `PackageError`: `damaged` if the entry is damaged, `io` if
   * the package file can no longer be read (for example because it was moved or deleted), and in the newer format
   * `unsupported` if decompressing it outlasts its time limit (it runs in a worker thread, never on the caller's), and
   * `cancelled` once `options.signal` aborts.
   */
  read(options?: MediaReadOptions): Promise<Uint8Array>
}

/**
 * A package's collection format: `'legacy'` is the older format (an uncompressed schema-11 collection, a JSON media
 * list and uncompressed media), `'newer'` the newer one (a Zstandard-compressed schema-18 collection, a compressed
 * protobuf media list and compressed media).
 */
export type CollectionFormat = 'legacy' | 'newer'

/** Everything read from a deck package. Apart from `format`, the same content reads the same in either format. */
export interface PackageContents {
  /** Which collection format it was read from. */
  format: CollectionFormat
  /**
   * The collection's current scheduler version from its config (`schedVer`): 1 or 2 (later schedulers still record
   * 2). Missing means 1. Older review log entries may predate an upgrade; see `PackageReview.ease`.
   */
  schedulerVersion: number
  /** When the collection was created, in Unix seconds (`col.crt`); review cards' `due` days count from its day. */
  createdAt: number
  noteTypes: PackageNoteType[]
  decks: PackageDeck[]
  notes: PackageNote[]
  cards: PackageCard[]
  /** Review log, oldest first. */
  reviews: PackageReview[]
  /** Media whose bytes are in the package, in media-list order. */
  media: PackageMedia[]
  /** Filenames the media list names but whose data entry is missing. */
  missingMedia: string[]
}

/** Limits a package must stay within; anything over them is refused before extraction. */
export interface PackageLimits {
  /** Size of the package file itself. */
  maxCompressedBytes: number
  /** Sum of every entry's declared uncompressed size. */
  maxUncompressedBytes: number
  /** Number of zip entries. At most 65,534: the archive's 16-bit count can't express more without zip64. */
  maxEntries: number
  /** Number of cards in the collection. */
  maxCards: number
}

export const DEFAULT_PACKAGE_LIMITS: PackageLimits = {
  maxCompressedBytes: 500 * 1024 * 1024,
  maxUncompressedBytes: 1024 * 1024 * 1024,
  maxEntries: 65_534,
  maxCards: 50_000
}

export type PackageErrorCode =
  | 'not_zip'
  | 'too_large'
  | 'too_many_entries'
  | 'too_many_cards'
  | 'no_collection'
  | 'newer_format'
  | 'unsupported'
  | 'damaged'
  /** The package file or the temporary folder couldn't be read or written (moved file, full disk, ...). */
  | 'io'
  /** The read was cancelled through `ReadPackageOptions.signal`. */
  | 'cancelled'
  /** Refused because an import is being committed (raised by the import service only). */
  | 'busy'

/** A package that can't be read. `message` is written for the user and can be shown as it is. */
export class PackageError extends Error {
  constructor(
    readonly code: PackageErrorCode,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options)
    this.name = 'PackageError'
  }
}

/** A damaged package; `detail` completes "This deck package (.apkg) is damaged: …". */
export const damaged = (detail: string, cause?: unknown): PackageError =>
  new PackageError('damaged', `This deck package (.apkg) is damaged: ${detail}.`, { cause })

/** The package file can no longer be read. */
export const packageUnreadable = (cause: unknown): PackageError =>
  new PackageError('io', 'This deck package (.apkg) can’t be read any more: it may have been moved or deleted.', { cause })

/** The temporary copy of the collection couldn't be made. */
export const tempUnwritable = (cause: unknown): PackageError =>
  new PackageError(
    'io',
    'This deck package (.apkg) can’t be unpacked: the temporary folder can’t be written, or the disk is full.',
    { cause }
  )
