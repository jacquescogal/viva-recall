// Tests and the e2e run only: writes small older-format deck packages (a schema-11 collection, a JSON media list,
// uncompressed media) with better-sqlite3 and fflate, for the import session and commit tests and for the e2e import
// through the built app (src/main/e2e/run.ts). No binary fixtures are committed.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { strToU8, zipSync, type Zippable } from 'fflate'

export const BASIC = 1700000000001
export const DECK = 1700000000100
export const SUBDECK = 1700000000101

export interface LegacyNote {
  id: number
  fields: string[]
  tags?: string
}
export interface LegacyCard {
  id: number
  noteId: number
  ord?: number
  queue?: number
  type?: number
  deckId?: number
}
export interface LegacyReview {
  id: number
  cardId: number
  ease: number
  type: number
  time?: number
}

export interface LegacyPackage {
  notes: LegacyNote[]
  cards: LegacyCard[]
  reviews?: LegacyReview[]
  /** By filename. */
  media?: Record<string, Uint8Array>
  schedVer?: number
}

export function legacyPackageBytes(work: string, p: LegacyPackage): Uint8Array {
  const file = join(work, `col-${Math.random().toString(36).slice(2)}.db`)
  const db = new Database(file)
  db.pragma('journal_mode = DELETE')
  db.exec(`
    CREATE TABLE col (id integer primary key, crt integer, mod integer, scm integer, ver integer, dty integer,
      usn integer, ls integer, conf text, models text, decks text, dconf text, tags text);
    CREATE TABLE notes (id integer primary key, guid text, mid integer, mod integer, usn integer, tags text,
      flds text, sfld integer, csum integer, flags integer, data text);
    CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, mod integer, usn integer,
      type integer, queue integer, due integer, ivl integer, factor integer, reps integer, lapses integer,
      left integer, odue integer, odid integer, flags integer, data text);
    CREATE TABLE revlog (id integer primary key, cid integer, usn integer, ease integer, ivl integer,
      lastIvl integer, factor integer, time integer, type integer);
  `)
  const models = {
    [BASIC]: {
      id: BASIC,
      name: 'Basic',
      type: 0,
      flds: [
        { name: 'Front', ord: 0 },
        { name: 'Back', ord: 1 }
      ],
      tmpls: [
        { name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{Back}}' },
        { name: 'Card 2', ord: 1, qfmt: '{{Back}}', afmt: '{{Front}}' }
      ]
    }
  }
  const decks = {
    1: { id: 1, name: 'Default', dyn: 0 },
    [DECK]: { id: DECK, name: 'Bio', dyn: 0 },
    [SUBDECK]: { id: SUBDECK, name: 'Bio::Cells', dyn: 0 }
  }
  db.prepare('INSERT INTO col VALUES (1, 0, 0, 0, 11, 0, 0, 0, ?, ?, ?, ?, ?)').run(
    JSON.stringify({ schedVer: p.schedVer ?? 2 }),
    JSON.stringify(models),
    JSON.stringify(decks),
    '{}',
    '{}'
  )
  db.transaction(() => {
    const note = db.prepare('INSERT INTO notes VALUES (?, ?, ?, 0, 0, ?, ?, 0, 0, 0, ?)')
    for (const n of p.notes) note.run(n.id, `g${n.id}`, BASIC, n.tags ?? '', n.fields.join('\x1f'), '')
    const card = db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, 0, 0, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)')
    for (const c of p.cards) card.run(c.id, c.noteId, c.deckId ?? SUBDECK, c.ord ?? 0, c.type ?? 0, c.queue ?? 0, '')
    const rev = db.prepare('INSERT INTO revlog VALUES (?, ?, 0, ?, 0, 0, 0, ?, ?)')
    for (const r of p.reviews ?? []) rev.run(r.id, r.cardId, r.ease, r.time ?? 5000, r.type)
  })()
  db.close()
  const bytes = readFileSync(file)
  rmSync(file, { force: true })
  const names = Object.keys(p.media ?? {})
  const entries: Zippable = { 'collection.anki2': bytes, media: strToU8(JSON.stringify(Object.fromEntries(names.map((n, i) => [String(i), n])))) }
  names.forEach((n, i) => {
    entries[String(i)] = p.media![n]
  })
  return zipSync(entries)
}

/** Writes the package to `work/name` and returns its path. */
export function writeLegacyPackage(work: string, p: LegacyPackage, name = 'deck.apkg'): string {
  const path = join(work, name)
  writeFileSync(path, legacyPackageBytes(work, p))
  return path
}
