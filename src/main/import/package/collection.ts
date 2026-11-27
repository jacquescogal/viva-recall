import Database from 'better-sqlite3'
import { bytesField, hasField, protoString, readMessage, varintField, type ProtobufField } from './protobuf'
import {
  damaged,
  PackageError,
  type CollectionFormat,
  type PackageCard,
  type PackageContents,
  type PackageDeck,
  type PackageNote,
  type PackageNoteType,
  type PackageReview
} from './types'

/**
 * Reading a package's collection with better-sqlite3. This runs in the collection reader's child process
 * (collectionReader.ts), never in the app's main process: a crafted SQLite file can make SQLite itself work for an
 * unbounded time (for example a fanned-out schema b-tree on page 1 stalls the schema load in the first prepare,
 * before any check here can run), and only a separate process can be killed out of a native SQLite call.
 */

/** The schema version each collection format must have. */
const SCHEMA_VERSION: Record<CollectionFormat, number> = { legacy: 11, newer: 18 }
/** The tables read from the collection. Each must be a plain table, so reading it runs no package-defined work. */
const COLLECTION_TABLES: Record<CollectionFormat, readonly string[]> = {
  legacy: ['col', 'notes', 'cards', 'revlog'],
  newer: ['col', 'notetypes', 'fields', 'templates', 'decks', 'config', 'notes', 'cards', 'revlog']
}

/** What the collection holds: `PackageContents` without the media, which the parent reads from the zip. */
export type CollectionData = Omit<PackageContents, 'format' | 'media' | 'missingMedia'>

/**
 * Reads the collection at `file` (a temporary copy), refusing one with more than `maxCards` cards.
 *
 * Ordering rule: nothing here bounds SQLite's running time; the parent's timeout and kill do. Within that, the cheap
 * defences run in this order, each before anything that could be slowed by what it rejects: open read-only, set
 * `trusted_schema = OFF` and `cell_size_check = ON` (pragmas that prepare nothing from the package), then the
 * structure check (first statement prepared, which loads the schema), then `quick_check` (every page once), and only
 * then `col`, the card count and the row reads.
 */
export function readCollection(file: string, maxCards: number, format: CollectionFormat = 'legacy'): CollectionData {
  if (format === 'newer') replaceUnknownCollations(file)
  let db: Database.Database
  try {
    // Keep this read-only: on a writable connection quick_check/integrity_check would also evaluate the package's
    // CHECK constraints, which a crafted collection could make expensive.
    db = new Database(file, { readonly: true, fileMustExist: true })
  } catch (e) {
    throw damaged('its card collection can’t be opened', e)
  }
  try {
    // The schema is the package's; don't let its views or triggers call functions.
    db.pragma('trusted_schema = OFF')
    db.pragma('cell_size_check = ON')
    checkStructure(db, COLLECTION_TABLES[format])
    checkIntegrity(db)
    const col = db.prepare('SELECT ver, crt FROM col').safeIntegers(true).get() as { ver: unknown; crt: unknown } | undefined
    if (!col) throw damaged('its card collection is empty')
    const ver = num(col.ver)
    if (ver !== SCHEMA_VERSION[format]) {
      throw new PackageError('unsupported', `This deck package (.apkg) holds a collection version (${ver}) that can’t be imported.`)
    }
    const cardCount = num((db.prepare('SELECT COUNT(*) AS n FROM cards').safeIntegers(true).get() as { n: unknown }).n)
    if (cardCount > maxCards) {
      throw new PackageError(
        'too_many_cards',
        `This deck package (.apkg) has ${cardCount.toLocaleString('en')} cards; at most ${maxCards.toLocaleString('en')} can be imported at once.`
      )
    }

    const rows = (sql: string, ...params: unknown[]): Record<string, unknown>[] =>
      db.prepare(sql).safeIntegers(true).all(...params) as Record<string, unknown>[]
    const notes: PackageNote[] = rows('SELECT id, guid, mid, flds, tags FROM notes ORDER BY id').map((r) => ({
      id: num(r.id),
      guid: text(r.guid),
      noteTypeId: num(r.mid),
      fields: text(r.flds).split('\x1f'),
      tags: text(r.tags).split(/\s+/).filter(Boolean)
    }))
    const cards: PackageCard[] = rows('SELECT id, nid, did, odid, ord, queue, type, ivl, due, reps, lapses FROM cards ORDER BY id').map((r) => ({
      id: num(r.id),
      noteId: num(r.nid),
      deckId: num(r.did),
      originalDeckId: num(r.odid),
      ord: num(r.ord),
      queue: num(r.queue),
      type: num(r.type),
      ivl: num(r.ivl),
      due: num(r.due),
      reps: num(r.reps),
      lapses: num(r.lapses)
    }))
    const reviews: PackageReview[] = rows('SELECT id, cid, ease, type, time FROM revlog ORDER BY id').map((r) => ({
      id: num(r.id),
      cardId: num(r.cid),
      ease: num(r.ease),
      type: num(r.type),
      time: num(r.time)
    }))

    let schedulerVersion: number
    let noteTypes: PackageNoteType[]
    let decks: PackageDeck[]
    if (format === 'legacy') {
      const legacy = rows('SELECT conf, models, decks FROM col')[0]
      const conf = parseJson(String(legacy.conf), 'settings')
      schedulerVersion = isObject(conf) && conf.schedVer !== undefined ? num(conf.schedVer) : 1
      noteTypes = readNoteTypes(parseJson(String(legacy.models), 'note types'))
      decks = readDecks(parseJson(String(legacy.decks), 'decks'))
    } else {
      const sched = rows('SELECT val FROM config WHERE KEY = ?', 'schedVer')[0]
      schedulerVersion = sched ? num(parseJson(blobText(sched.val), 'settings')) : 1
      noteTypes = readNewerNoteTypes(rows, notes)
      decks = rows('SELECT id, name, kind FROM decks ORDER BY id').map((r) => ({
        id: num(r.id),
        name: text(r.name).split('\x1f').join('::'),
        filtered: decode(r.kind, 'decks', (kind) => hasField(kind, 2))
      }))
    }

    return { schedulerVersion, createdAt: num(col.crt), noteTypes, decks, notes, cards, reviews }
  } catch (e) {
    if (e instanceof PackageError) throw e
    throw damaged('its card collection can’t be read', e)
  } finally {
    db.close()
  }
}

/**
 * Refuses a collection whose tables could run package-defined work when read: a view (for example an endless
 * recursive query named `cards`), a virtual table, a generated column, or any trigger. Only reads `sqlite_master`
 * and table metadata, so it is quick whatever the package holds.
 */
function checkStructure(db: Database.Database, tables: readonly string[]): void {
  const objects = db.prepare('SELECT type, name, sql FROM sqlite_master').all() as { type: string; name: string; sql: string | null }[]
  if (objects.some((o) => o.type === 'trigger')) throw damaged('its card collection has an unexpected structure')
  for (const table of tables) {
    const found = objects.find((o) => o.name.toLowerCase() === table)
    if (!found || found.type !== 'table' || /^\s*create\s+virtual\b/i.test(found.sql ?? '')) {
      throw damaged('its card collection has an unexpected structure')
    }
    // table_xinfo's `hidden` is non-zero for generated columns (and hidden virtual-table columns).
    const columns = db.pragma(`table_xinfo(${table})`) as { hidden: number }[]
    if (columns.some((c) => c.hidden !== 0)) throw damaged('its card collection has an unexpected structure')
  }
}

/**
 * Refuses a collection whose b-trees are corrupt. A crafted file can keep every table plain and still make a scan
 * endless in practice: interior pages whose child pointers all name the same page are revisited once per pointer at
 * each level. `quick_check` visits each page once, so it finishes in time proportional to the file size, and catches
 * that before any query scans a table.
 */
function checkIntegrity(db: Database.Database): void {
  const result = db.pragma('quick_check') as { quick_check: string }[]
  if (result.length !== 1 || result[0].quick_check !== 'ok') throw damaged('its card collection is corrupted')
}

/**
 * The newer collection's name columns use a collation (`unicase`) that this SQLite doesn't have, and
 * `quick_check` needs every index's collation, so it would fail on every real package. This rewrites that collation
 * name to SQLite's built-in `NOCASE` in the schema text of the temporary copy, and nothing else, before the
 * read-only connection that checks and reads it is opened. No package-defined SQL runs and nothing is checked on
 * this connection (quick_check on a writable one would evaluate CHECK constraints); `quick_check` doesn't compare
 * index keys and no query reads by name, so the different case folding doesn't matter. It runs in the collection
 * reader's process, under the same time limit as the rest of the read.
 *
 * The match is textual: it also rewrites `collate unicase` inside a string literal in the schema (a CHECK or DEFAULT
 * text, say) and misses bracketed, backticked or comment-split spellings. Both are harmless: the text is only ever
 * read back by SQLite, and a missed spelling just leaves `quick_check` failing, so the package is refused as damaged.
 */
function replaceUnknownCollations(file: string): void {
  const UNICASE = /\bcollate\s+("?)unicase\1(?![\w$])/gi
  let db: Database.Database
  try {
    db = new Database(file, { fileMustExist: true })
  } catch (e) {
    throw damaged('its card collection can’t be opened', e)
  }
  try {
    db.pragma('trusted_schema = OFF')
    db.pragma('cell_size_check = ON')
    db.unsafeMode(true)
    db.pragma('writable_schema = ON')
    const objects = db.prepare('SELECT rowid AS id, sql FROM sqlite_master').all() as { id: number; sql: unknown }[]
    const update = db.prepare('UPDATE sqlite_master SET sql = ? WHERE rowid = ?')
    db.transaction(() => {
      for (const o of objects) {
        if (typeof o.sql !== 'string') continue
        const sql = o.sql.replace(UNICASE, 'COLLATE NOCASE')
        if (sql !== o.sql) update.run(sql, o.id)
      }
    })()
    db.pragma('writable_schema = OFF')
  } catch (e) {
    throw damaged('its card collection can’t be read', e)
  } finally {
    db.close()
  }
}

/** A newer collection's note types, from its `notetypes`, `fields` and `templates` tables. */
function readNewerNoteTypes(
  rows: (sql: string, ...params: unknown[]) => Record<string, unknown>[],
  notes: PackageNote[]
): PackageNoteType[] {
  const fieldRows = rows('SELECT ntid, ord, name FROM fields ORDER BY ntid, ord')
  const templateRows = rows('SELECT ntid, ord, name, config FROM templates ORDER BY ntid, ord')
  return rows('SELECT id, name, config FROM notetypes ORDER BY id').map((r) => {
    const id = num(r.id)
    const templates = templateRows
      .filter((t) => num(t.ntid) === id)
      .map((t) => {
        const [front, back] = decode(t.config, 'note types', (config) =>
          [1, 2].map((field) => {
            const v = bytesField(config, field)
            return v ? protoString(v) : ''
          })
        )
        return { name: text(t.name), front, back }
      })
    return {
      id,
      name: text(r.name),
      isCloze: noteTypeIsCloze(r.config, id, notes),
      fieldNames: fieldRows.filter((f) => num(f.ntid) === id).map((f) => text(f.name)),
      templateCount: templates.length,
      templates
    }
  })
}

const CLOZE_MARKER = /\{\{c\d+::/

/**
 * Whether a newer note type is cloze: its config's kind (field 1: 0 standard, 1 cloze) or, if the config can't be
 * decoded, whether any of its notes has a cloze marker in its first field.
 */
function noteTypeIsCloze(config: unknown, id: number, notes: PackageNote[]): boolean {
  try {
    return varintField(readMessage(blobBytes(config)), 1) === 1
  } catch {
    return notes.some((n) => n.noteTypeId === id && CLOZE_MARKER.test(n.fields[0] ?? ''))
  }
}

/** A SQL blob (or text) value's bytes. */
function blobBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v
  if (typeof v === 'string') return new TextEncoder().encode(v)
  if (v === null || v === undefined) return new Uint8Array(0)
  throw damaged('it holds an invalid value')
}

const blobText = (v: unknown): string => (typeof v === 'string' ? v : new TextDecoder().decode(blobBytes(v)))

/** Decodes a protobuf blob and reads it with `read`, refusing a malformed one as damaged `what`. */
function decode<T>(v: unknown, what: string, read: (message: ProtobufField[]) => T): T {
  try {
    return read(readMessage(blobBytes(v)))
  } catch (e) {
    if (e instanceof PackageError) throw e
    throw damaged(`its ${what} can’t be read`, e)
  }
}

function readNoteTypes(models: unknown): PackageNoteType[] {
  if (!isObject(models)) throw damaged('its note types can’t be read')
  return Object.entries(models).map(([key, m]) => {
    if (!isObject(m) || !Array.isArray(m.flds) || !Array.isArray(m.tmpls)) throw damaged('its note types can’t be read')
    const fields = byOrd(m.flds)
    const templates = byOrd(m.tmpls)
    return {
      id: num(m.id ?? key),
      name: String(m.name ?? ''),
      isCloze: num(m.type ?? 0) === 1,
      fieldNames: fields.map((f) => String(f.name ?? '')),
      templateCount: templates.length,
      templates: templates.map((t) => ({ name: String(t.name ?? ''), front: String(t.qfmt ?? ''), back: String(t.afmt ?? '') }))
    }
  })
}

function readDecks(decks: unknown): PackageDeck[] {
  if (!isObject(decks)) throw damaged('its decks can’t be read')
  return Object.entries(decks).map(([key, d]) => {
    if (!isObject(d)) throw damaged('its decks can’t be read')
    return { id: num(d.id ?? key), name: String(d.name ?? ''), filtered: num(d.dyn ?? 0) === 1 }
  })
}

/** Field or template objects in `ord` order (falling back to list order where `ord` is missing). */
function byOrd(list: unknown[]): Record<string, unknown>[] {
  return list
    .map((x, i) => {
      if (!isObject(x)) throw damaged('its note types can’t be read')
      return { x, ord: x.ord === undefined || x.ord === null ? i : num(x.ord) }
    })
    .sort((a, b) => a.ord - b.ord)
    .map((e) => e.x)
}

/** A SQL text value; NULL reads as an empty string rather than the text "null". */
const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v))

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A safe integer from a SQLite or JSON value (bigint, number or numeric string); anything else means damage. */
function num(v: unknown): number {
  const n = typeof v === 'bigint' ? Number(v) : typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  if (!Number.isSafeInteger(n) || (typeof v === 'bigint' && BigInt(n) !== v)) throw damaged('it holds an invalid number')
  return n
}

export function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw damaged(`its ${what} can’t be read`)
  }
}
