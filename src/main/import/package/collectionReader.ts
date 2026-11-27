/**
 * Child-process entry for reading a package's collection (built as its own entry, out/main/collectionReader.js).
 *
 * The parent (`readCollectionInChild` in readCollectionInChild.ts) forks this with ELECTRON_RUN_AS_NODE=1 so that
 * better-sqlite3's Electron build loads, sends one `ReaderRequest`, and kills the process if no `ReaderReply` arrives
 * within its time limit. A crafted SQLite file can keep SQLite busy inside one native call, which neither a check
 * nor a worker thread can interrupt; killing this process can.
 *
 * Ordering rule: this process only reads the package's data. For the newer format it first renames one collation in
 * the temporary copy's schema text (see `replaceUnknownCollations` in collection.ts); then it opens the copy read-only
 * and runs `readCollection`, whose checks (structure, then `quick_check`) run before any table is read. Those checks are defence in depth; the
 * parent's timeout is what guarantees the read ends.
 */
import { readCollection, type CollectionData } from './collection'
import { PackageError, type CollectionFormat, type PackageErrorCode } from './types'

export interface ReaderRequest {
  file: string
  maxCards: number
  /** Which collection format the file is in (always decompressed already). Missing means `'legacy'`. */
  format?: CollectionFormat
}

export type ReaderReply =
  | { ok: true; data: CollectionData }
  | { ok: false; code: PackageErrorCode; message: string; detail?: string }

function handle(request: ReaderRequest): ReaderReply {
  try {
    return { ok: true, data: readCollection(request.file, request.maxCards, request.format === 'newer' ? 'newer' : 'legacy') }
  } catch (e) {
    const cause = e instanceof Error ? e.cause : undefined
    const detail = cause instanceof Error ? cause.message : e instanceof Error ? e.message : String(e)
    if (e instanceof PackageError) return { ok: false, code: e.code, message: e.message, detail }
    return { ok: false, code: 'damaged', message: 'This deck package (.apkg) is damaged: its card collection can’t be read.', detail }
  }
}

if (process.send) {
  const send = process.send.bind(process)
  // Exit with the parent: an orphaned reader must not keep running.
  process.on('disconnect', () => process.exit(0))
  process.once('message', (request: ReaderRequest) => {
    send(handle(request), undefined, {}, () => process.exit(0))
  })
}
