import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PACKAGE_LIMITS, PackageError, readPackage } from './index'
import { collectionTimeoutMs } from './readCollectionInChild'
import { MAX_MEDIA_LIST_BYTES, sweepStalePackageTemp } from './readPackage'
import { pbBytes, pbInt, pbMessage, rleFrame, sequenceBomb, zstdFrame } from './testing/encode'
import { decodeTimeoutMs } from './zstdDecoder'

// Fixture packages are built here with better-sqlite3 and fflate; no binary fixtures are committed.

// Most tests here start a collection reader process, which took over 5 s under several suites at once, so vitest's
// 5 s default would time out a test for the machine's load. Every wait in these tests is bounded by the reads' own
// time limits (30 s at most for these fixtures, most far shorter), so this is only a guard against a hang; what a
// test says about time it asserts itself, timed from the reader's start.
vi.setConfig({ testTimeout: 60_000 })

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

const BASIC_ID = 1700000000001
const CLOZE_ID = 1700000000002
const DECK_PARENT = 1700000000100
const DECK_CHILD = 1700000000101

const models = {
  [BASIC_ID]: {
    id: BASIC_ID,
    name: 'Basic',
    type: 0,
    // Out of order on purpose: the reader sorts by ord.
    flds: [
      { name: 'Back', ord: 1 },
      { name: 'Front', ord: 0 }
    ],
    tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id=answer>{{Back}}' }]
  },
  [CLOZE_ID]: {
    id: CLOZE_ID,
    name: 'Cloze',
    type: 1,
    flds: [
      { name: 'Text', ord: 0 },
      { name: 'Back Extra', ord: 1 }
    ],
    tmpls: [{ name: 'Cloze', ord: 0, qfmt: '{{cloze:Text}}', afmt: '{{cloze:Text}}<br>{{Back Extra}}' }]
  }
}
const decks = {
  1: { id: 1, name: 'Default', dyn: 0 },
  [DECK_PARENT]: { id: DECK_PARENT, name: 'Languages', dyn: 0 },
  [DECK_CHILD]: { id: DECK_CHILD, name: 'Languages::French', dyn: 0 }
}

interface Fixture {
  ver?: number
  notes?: [id: number, mid: number, flds: string, tags: string][]
  cards?: [id: number, nid: number, did: number, ord: number, queue: number, type: number][]
  revlog?: [id: number, cid: number, ease: number, type: number, time: number][]
  /** SQL run after the rows are inserted, to craft a hostile structure. */
  tweak?: string
  /** Corrupts this table's b-tree so a scan revisits one subtree hundreds of times per level (see `fanOutOnePage`). */
  corrupt?: 'cards' | 'revlog' | 'sqlite_master'
}

const defaultFixture: Required<Omit<Fixture, 'tweak' | 'corrupt'>> = {
  ver: 11,
  notes: [
    [1700000001000, BASIC_ID, 'bonjour\x1fhello', ' greetings french '],
    [1700000002000, CLOZE_ID, 'Paris is the {{c1::capital}} of {{c2::France}}\x1f<img src="map.png">', '']
  ],
  cards: [
    [1700000003000, 1700000001000, DECK_CHILD, 0, 2, 2],
    [1700000004000, 1700000002000, DECK_CHILD, 0, -1, 0], // suspended
    [1700000005000, 1700000002000, DECK_PARENT, 1, 0, 0]
  ],
  revlog: [
    [1700000006000, 1700000003000, 3, 0, 4200],
    [1700000007000, 1700000003000, 1, 1, 9000]
  ]
}

let work: string
let temp: string

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'vr-pkg-test-'))
  temp = join(work, 'tmp', 'nested')
  mkdirSync(temp, { recursive: true })
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

/** A schema-11 collection file's bytes. */
function collection(f: Fixture = {}): Uint8Array {
  const data = { ...defaultFixture, ...f }
  const file = join(work, `col-${Math.random().toString(36).slice(2)}.db`)
  const db = new Database(file)
  db.pragma('page_size = 4096')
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
  db.prepare('INSERT INTO col VALUES (1, 0, 0, 0, ?, 0, 0, 0, ?, ?, ?, ?, ?)').run(
    data.ver,
    JSON.stringify({ schedVer: 2 }),
    JSON.stringify(models),
    JSON.stringify(decks),
    '{}',
    '{}'
  )
  db.transaction(() => {
    for (const [id, mid, flds, tags] of data.notes) {
      db.prepare('INSERT INTO notes VALUES (?, ?, ?, 0, 0, ?, ?, 0, 0, 0, ?)').run(id, `g${id}`, mid, tags, flds, '')
    }
    for (const [id, nid, did, ord, queue, type] of data.cards) {
      db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, 0, 0, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)').run(id, nid, did, ord, type, queue, '')
    }
    for (const [id, cid, ease, type, time] of data.revlog) {
      db.prepare('INSERT INTO revlog VALUES (?, ?, 0, ?, 0, 0, 0, ?, ?)').run(id, cid, ease, time, type)
    }
  })()
  if (f.tweak) db.exec(f.tweak)
  const root =
    f.corrupt === 'sqlite_master'
      ? 1
      : f.corrupt
        ? (db.prepare('SELECT rootpage FROM sqlite_master WHERE name = ?').get(f.corrupt) as { rootpage: number }).rootpage
        : 0
  db.close()
  const bytes = readFileSync(file)
  return root ? fanOutOnePage(bytes, root) : bytes
}

/**
 * Rewrites a table's root and the next two interior levels so every interior page has 510 child pointers (480 on
 * page 1, after the file header), all to the same next page. No page repeats on any one path, so SQLite's depth guard
 * never fires, but a full scan visits the leaf 510^3 times. Needs a table whose root is an interior page with at
 * least three children. Root 1 is the schema table itself, which SQLite scans to load the schema.
 */
function fanOutOnePage(bytes: Buffer, root: number): Buffer {
  const PS = 4096
  const data = Buffer.from(bytes)
  // Page 1 starts with the 100-byte file header; its b-tree page header follows it.
  const at = (page: number): number => (page - 1) * PS + (page === 1 ? 100 : 0)
  const r = at(root)
  if (data[r] !== 0x05) throw new Error('root is not an interior table page')
  const cells = data.readUInt16BE(r + 3)
  // Cell offsets count from the start of the page, not from its b-tree header.
  const kids = Array.from({ length: cells }, (_, i) => data.readUInt32BE((root - 1) * PS + data.readUInt16BE(r + 12 + 2 * i)))
  if (kids.length < 3) throw new Error('root has too few children')
  const [leaf, i1, i2] = kids
  const interior = (page: number, child: number): void => {
    const N = page === 1 ? 480 : 510
    const start = PS - N * 6
    // Cell offsets count from the page's start, so page 1's content starts at the same place as any other page's.
    const p = Buffer.alloc(page === 1 ? PS - 100 : PS)
    const cellOffset = page === 1 ? -100 : 0
    p[0] = 0x05
    p.writeUInt16BE(0, 1) // first freeblock
    p.writeUInt16BE(N, 3) // cell count
    p.writeUInt16BE(start, 5) // cell content start
    p[7] = 0 // fragmented bytes
    p.writeUInt32BE(child, 8) // right-most pointer
    for (let k = 0; k < N; k++) {
      const off = start + k * 6 + cellOffset
      p.writeUInt16BE(off - cellOffset, 12 + 2 * k)
      p.writeUInt32BE(child, off)
      const key = k + 1 // two-byte varint rowid key
      p[off + 4] = 0x80 | (key >> 7)
      p[off + 5] = key & 0x7f
    }
    p.copy(data, at(page))
  }
  interior(root, i1)
  interior(i1, i2)
  interior(i2, leaf)
  return data
}

function writePackage(entries: Zippable | Uint8Array, name = 'deck.apkg'): string {
  const path = join(work, name)
  writeFileSync(path, entries instanceof Uint8Array ? entries : zipSync(entries))
  return path
}

const standardPackage = (): Zippable => ({
  'collection.anki21': collection(),
  media: strToU8(JSON.stringify({ 0: 'map.png' })),
  0: PNG
})

/** Calls `patch` with a copy of the zip and the offset of `name`'s central directory header. */
function patchCentral(zip: Uint8Array, name: string, patch: (buf: Buffer, at: number) => void): Buffer {
  const buf = Buffer.from(zip)
  for (let i = buf.length - 46; i >= 0; i--) {
    if (buf.readUInt32LE(i) !== 0x02014b50) continue
    const len = buf.readUInt16LE(i + 28)
    if (buf.subarray(i + 46, i + 46 + len).toString() === name) {
      patch(buf, i)
      return buf
    }
  }
  throw new Error(`no central entry for ${name}`)
}

/** Sets the declared uncompressed size of `name` in the zip's central directory. */
const patchDeclaredSize = (zip: Uint8Array, name: string, size: number): Buffer =>
  patchCentral(zip, name, (buf, at) => buf.writeUInt32LE(size, at + 24))

/** Sets the end-of-central-directory record's entry counts. */
function patchEntryCount(zip: Uint8Array, count: number): Buffer {
  const buf = Buffer.from(zip)
  const at = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  buf.writeUInt16LE(count, at + 8)
  buf.writeUInt16LE(count, at + 10)
  return buf
}

async function refusal(promise: Promise<unknown>): Promise<PackageError> {
  const e = await promise.then(
    () => null,
    (err: unknown) => err
  )
  expect(e).toBeInstanceOf(PackageError)
  const err = e as PackageError
  expect(err.message).toContain('deck package')
  expect(err.message).not.toMatch(/anki/i)
  return err
}

const tempIsEmpty = (): void => expect(readdirSync(temp)).toEqual([])

/**
 * Times a read from the moment its collection reader starts, not from the call: building the fixture and starting the
 * reader process can take seconds on a heavily loaded machine, and neither is what a "promptly" test is about.
 */
function fromReaderStart(): { onReaderStart: () => void; elapsed: () => number } {
  let at: number | undefined
  return {
    onReaderStart: () => void (at ??= Date.now()),
    elapsed: () => {
      expect(at, 'the collection reader started').toBeDefined()
      return Date.now() - at!
    }
  }
}

const unscheduled = { ivl: 0, due: 0, reps: 0, lapses: 0 }

/** Whether a process with this id is still running. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Runs `fn` with the environment variable `name` set to `value`. */
async function withEnv<T>(name: string, value: string, fn: () => Promise<T>): Promise<T> {
  const saved = process.env[name]
  process.env[name] = value
  try {
    return await fn()
  } finally {
    if (saved === undefined) delete process.env[name]
    else process.env[name] = saved
  }
}

/** Runs `fn` with the collection reader script replaced by `source`. */
async function withReaderScript<T>(source: string, fn: () => Promise<T>): Promise<T> {
  const script = join(work, `reader-${Math.random().toString(36).slice(2)}.cjs`)
  writeFileSync(script, source)
  return withEnv('VR_COLLECTION_READER', script, fn)
}

/** A collection whose schema table is fanned out on page 1, so loading its schema never ends. */
function endlessSchemaPackage(): string {
  // 400 extra tables make the schema table's root (page 1) an interior page.
  const tweak = Array.from({ length: 400 }, (_, i) => `CREATE TABLE t${i} (id integer primary key, a text, b text, c text, d text);`).join('\n')
  return writePackage({ 'collection.anki21': collection({ tweak, corrupt: 'sqlite_master' }) })
}

describe('readPackage', () => {
  it('reads note types, decks, notes, cards, review log and media from an older-format package', async () => {
    const contents = await readPackage(writePackage(standardPackage()), {}, { tempDir: temp })

    expect(contents.format).toBe('legacy')
    expect(contents.schedulerVersion).toBe(2)
    expect(contents.createdAt).toBe(0)
    expect(contents.noteTypes).toEqual([
      {
        id: BASIC_ID,
        name: 'Basic',
        isCloze: false,
        fieldNames: ['Front', 'Back'],
        templateCount: 1,
        templates: [{ name: 'Card 1', front: '{{Front}}', back: '{{FrontSide}}<hr id=answer>{{Back}}' }]
      },
      {
        id: CLOZE_ID,
        name: 'Cloze',
        isCloze: true,
        fieldNames: ['Text', 'Back Extra'],
        templateCount: 1,
        templates: [{ name: 'Cloze', front: '{{cloze:Text}}', back: '{{cloze:Text}}<br>{{Back Extra}}' }]
      }
    ])
    expect(contents.decks).toEqual(
      expect.arrayContaining([
        { id: DECK_PARENT, name: 'Languages', filtered: false },
        { id: DECK_CHILD, name: 'Languages::French', filtered: false }
      ])
    )
    expect(contents.notes).toEqual([
      { id: 1700000001000, guid: 'g1700000001000', noteTypeId: BASIC_ID, fields: ['bonjour', 'hello'], tags: ['greetings', 'french'] },
      {
        id: 1700000002000,
        guid: 'g1700000002000',
        noteTypeId: CLOZE_ID,
        fields: ['Paris is the {{c1::capital}} of {{c2::France}}', '<img src="map.png">'],
        tags: []
      }
    ])
    expect(contents.cards).toEqual([
      { id: 1700000003000, noteId: 1700000001000, deckId: DECK_CHILD, originalDeckId: 0, ord: 0, queue: 2, type: 2, ...unscheduled },
      { id: 1700000004000, noteId: 1700000002000, deckId: DECK_CHILD, originalDeckId: 0, ord: 0, queue: -1, type: 0, ...unscheduled },
      { id: 1700000005000, noteId: 1700000002000, deckId: DECK_PARENT, originalDeckId: 0, ord: 1, queue: 0, type: 0, ...unscheduled }
    ])
    expect(contents.reviews).toEqual([
      { id: 1700000006000, cardId: 1700000003000, ease: 3, type: 0, time: 4200 },
      { id: 1700000007000, cardId: 1700000003000, ease: 1, type: 1, time: 9000 }
    ])
    expect(contents.media.map(({ index, name, size }) => ({ index, name, size }))).toEqual([
      { index: '0', name: 'map.png', size: PNG.length }
    ])
    expect(Array.from(await contents.media[0].read())).toEqual(Array.from(PNG))
    expect(contents.missingMedia).toEqual([])
    tempIsEmpty()
  })

  it('prefers the later older-format collection over the original one', async () => {
    const path = writePackage({
      'collection.anki2': collection({ notes: [[1, BASIC_ID, 'old\x1fold', '']], cards: [], revlog: [] }),
      'collection.anki21': collection()
    })
    const contents = await readPackage(path, {}, { tempDir: temp })
    expect(contents.notes.map((n) => n.fields[0])).toEqual(['bonjour', 'Paris is the {{c1::capital}} of {{c2::France}}'])
  })

  it('reads a package with only the original collection', async () => {
    const contents = await readPackage(writePackage({ 'collection.anki2': collection() }), {}, { tempDir: temp })
    expect(contents.cards).toHaveLength(3)
    expect(contents.media).toEqual([])
  })

  it('lists media named in the media list but missing from the package', async () => {
    const path = writePackage({ 'collection.anki21': collection(), media: strToU8(JSON.stringify({ 0: 'a.png', 1: 'gone.png' })), 0: PNG })
    const contents = await readPackage(path, {}, { tempDir: temp })
    expect(contents.media.map((m) => m.name)).toEqual(['a.png'])
    expect(contents.missingMedia).toEqual(['gone.png'])
  })

  describe('limits', () => {
    it('refuses a file over the compressed limit before reading it', async () => {
      const err = await refusal(readPackage(writePackage(standardPackage()), { maxCompressedBytes: 100 }, { tempDir: temp }))
      expect(err.code).toBe('too_large')
      // Its size and the limit, once, without repeating the file type the learner just picked.
      expect(err.message).toMatch(/^This deck package is [\d.]+ MB; the limit is 0 MB\.$/)
      tempIsEmpty()
    })

    it('refuses contents declared over the uncompressed limit without extracting anything', async () => {
      const err = await refusal(readPackage(writePackage(standardPackage()), { maxUncompressedBytes: 1000 }, { tempDir: temp }))
      expect(err.code).toBe('too_large')
      expect(err.message).toMatch(/too large/)
      tempIsEmpty()
    })

    it('stops an entry that unpacks to more than it declares', async () => {
      const zip = zipSync(standardPackage())
      const actual = collection().length
      const err = await refusal(readPackage(writePackage(patchDeclaredSize(zip, 'collection.anki21', actual - 100)), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/more than its listed size/)
      tempIsEmpty()
    })

    it('stops a lying entry within the uncompressed limit', async () => {
      // A small entry that really unpacks to 4 MB but claims 10 bytes, with a 1 MB limit.
      const zip = zipSync({ 'collection.anki21': new Uint8Array(4 * 1024 * 1024) })
      const path = writePackage(patchDeclaredSize(zip, 'collection.anki21', 10))
      const err = await refusal(readPackage(path, { maxUncompressedBytes: 1024 * 1024 }, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      tempIsEmpty()
    })

    it('defaults the entry limit to the most a plain zip can count', () => {
      expect(DEFAULT_PACKAGE_LIMITS.maxEntries).toBe(65_534)
    })

    it('refuses a media list over its size cap without reading it', async () => {
      const zip = zipSync(standardPackage())
      const path = writePackage(patchDeclaredSize(zip, 'media', MAX_MEDIA_LIST_BYTES + 1))
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/media list is too large/)
      tempIsEmpty()
    })

    it('refuses too many entries', async () => {
      const err = await refusal(readPackage(writePackage(standardPackage()), { maxEntries: 2 }, { tempDir: temp }))
      expect(err.code).toBe('too_many_entries')
      tempIsEmpty()
    })

    it('refuses a collection with more cards than the card limit', async () => {
      const err = await refusal(readPackage(writePackage(standardPackage()), { maxCards: 2 }, { tempDir: temp }))
      expect(err.code).toBe('too_many_cards')
      expect(err.message).toContain('3 cards')
      expect(err.message).toContain('at most 2')
      tempIsEmpty()
    })
  })

  describe('unreadable packages', () => {
    it('refuses a file that is not a zip archive', async () => {
      const path = join(work, 'notes.apkg')
      writeFileSync(path, 'just some text, certainly not a zip archive')
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('not_zip')
      tempIsEmpty()
    })

    it('refuses an empty file and a missing file', async () => {
      const empty = join(work, 'empty.apkg')
      writeFileSync(empty, '')
      expect((await refusal(readPackage(empty, {}, { tempDir: temp }))).code).toBe('not_zip')
      expect((await refusal(readPackage(join(work, 'nope.apkg'), {}, { tempDir: temp }))).code).toBe('not_zip')
    })

    it('refuses a zip with no collection', async () => {
      const err = await refusal(readPackage(writePackage({ 'readme.txt': strToU8('hi') }), {}, { tempDir: temp }))
      expect(err.code).toBe('no_collection')
      tempIsEmpty()
    })

    it('refuses a collection that is not a database', async () => {
      const err = await refusal(readPackage(writePackage({ 'collection.anki21': strToU8('not sqlite') }), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      tempIsEmpty()
    })

    it('refuses a collection of another schema version', async () => {
      const err = await refusal(readPackage(writePackage({ 'collection.anki21': collection({ ver: 18 }) }), {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      tempIsEmpty()
    })

    it('refuses an entry that fails its checksum', async () => {
      const zip = Buffer.from(zipSync({ 'collection.anki21': collection() }, { level: 0 }))
      // Flip a byte inside the stored collection's data (just past its local header and name).
      zip[30 + 'collection.anki21'.length + 200] ^= 0xff
      const err = await refusal(readPackage(writePackage(zip), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      tempIsEmpty()
    })

    it('refuses a damaged media list', async () => {
      const err = await refusal(
        readPackage(writePackage({ 'collection.anki21': collection(), media: strToU8('{not json') }), {}, { tempDir: temp })
      )
      expect(err.code).toBe('damaged')
      tempIsEmpty()
    })
  })

  describe('hostile collections', () => {
    const endless = 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c)'
    const cases: [string, string][] = [
      ['a view named cards', `DROP TABLE cards; CREATE VIEW cards AS ${endless} SELECT x AS id, x AS nid, x AS did, 0 AS odid, 0 AS ord, 0 AS queue, 0 AS type FROM c`],
      ['a view named notes', `DROP TABLE notes; CREATE VIEW notes AS ${endless} SELECT x AS id, '' AS guid, 1 AS mid, '' AS flds, '' AS tags FROM c`],
      ['a generated column', `ALTER TABLE notes ADD COLUMN g integer GENERATED ALWAYS AS (length(flds)) VIRTUAL`],
      ['a trigger', `CREATE TRIGGER t AFTER INSERT ON notes BEGIN SELECT 1; END`],
      ['a missing table', `DROP TABLE revlog`]
    ]
    for (const [what, tweak] of cases) {
      it(`refuses ${what} promptly as damaged`, async () => {
        const path = writePackage({ 'collection.anki21': collection({ tweak }) })
        const timing = fromReaderStart()
        const err = await refusal(readPackage(path, {}, { tempDir: temp, onReaderStart: timing.onReaderStart }))
        expect(err.code).toBe('damaged')
        expect(err.message).toMatch(/unexpected structure/)
        // Measured from the reader's start: about 110-150 ms alone, under 0.7 s with four full suites running at once
        // (load average 16 on 4 cores). An endless view that was queried would run to the 30 s collection time limit
        // instead.
        expect(timing.elapsed()).toBeLessThan(10_000)
        tempIsEmpty()
      })
    }
  })

  describe('corrupt collections', () => {
    const many = (n: number): NonNullable<Fixture['cards']> =>
      Array.from({ length: n }, (_, i) => [i + 1, 1700000001000, DECK_CHILD, 0, 0, 0] as [number, number, number, number, number, number])
    const manyReviews = (n: number): NonNullable<Fixture['revlog']> =>
      Array.from({ length: n }, (_, i) => [i + 1, 1700000003000, 3, 1, 1000] as [number, number, number, number, number])

    it('refuses promptly a cards table whose interior pages all point at one page', async () => {
      const path = writePackage({ 'collection.anki21': collection({ cards: many(20_000), corrupt: 'cards' }) })
      const timing = fromReaderStart()
      const err = await refusal(readPackage(path, {}, { tempDir: temp, onReaderStart: timing.onReaderStart }))
      expect(err.code).toBe('damaged')
      // Measured from the reader's start: about 120 ms alone, about 0.5 s with four full suites running at once (load
      // average 16 on 4 cores). A reader that followed the looping pages would run to the collection's time limit
      // (30 s or more) instead.
      expect(timing.elapsed()).toBeLessThan(10_000)
      tempIsEmpty()
    }, 60_000)

    it('refuses promptly a review log whose interior pages all point at one page', async () => {
      const path = writePackage({ 'collection.anki21': collection({ revlog: manyReviews(20_000), corrupt: 'revlog' }) })
      const timing = fromReaderStart()
      const err = await refusal(readPackage(path, {}, { tempDir: temp, onReaderStart: timing.onReaderStart }))
      expect(err.code).toBe('damaged')
      // Measured from the reader's start: about 120 ms alone, about 0.5 s with four full suites running at once (load
      // average 16 on 4 cores). A reader that followed the looping pages would run to the collection's time limit
      // (30 s or more) instead.
      expect(timing.elapsed()).toBeLessThan(10_000)
      tempIsEmpty()
    }, 60_000)

    it('still reads the same large collection when it is not corrupted', async () => {
      const path = writePackage({ 'collection.anki21': collection({ cards: many(20_000), revlog: manyReviews(20_000) }) })
      const contents = await readPackage(path, {}, { tempDir: temp })
      expect(contents.cards).toHaveLength(20_000)
      expect(contents.reviews).toHaveLength(20_000)
      tempIsEmpty()
    })
  })

  describe('zip structure', () => {
    it('refuses duplicate entry names', async () => {
      const zip = zipSync({ 'collection.anki21': collection(), aaaa: strToU8('1'), bbbb: strToU8('2') })
      const path = writePackage(patchCentral(zip, 'bbbb', (buf, at) => buf.write('aaaa', at + 46)))
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/same file twice/)
      tempIsEmpty()
    })

    it('refuses a zip64 entry count', async () => {
      const err = await refusal(readPackage(writePackage(patchEntryCount(zipSync(standardPackage()), 0xffff)), {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      tempIsEmpty()
    })

    it('refuses zip64 entry sizes', async () => {
      const path = writePackage(patchDeclaredSize(zipSync(standardPackage()), '0', 0xffffffff))
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      tempIsEmpty()
    })

    it('refuses an encrypted entry', async () => {
      const zip = zipSync(standardPackage())
      const path = writePackage(patchCentral(zip, '0', (buf, at) => buf.writeUInt16LE(buf.readUInt16LE(at + 8) | 1, at + 8)))
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/password-protected/)
      tempIsEmpty()
    })

    it('refuses an unsupported compression method', async () => {
      const zip = zipSync(standardPackage())
      const path = writePackage(patchCentral(zip, 'collection.anki21', (buf, at) => buf.writeUInt16LE(12, at + 10)))
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/compression method/)
      tempIsEmpty()
    })

    it('skips directory entries', async () => {
      const path = writePackage({ ...standardPackage(), 'images/': new Uint8Array(0) })
      const contents = await readPackage(path, {}, { tempDir: temp })
      expect(contents.cards).toHaveLength(3)
      expect(contents.media.map((m) => m.index)).toEqual(['0'])
      tempIsEmpty()
    })
  })

  it('reaches media only by index and never writes an entry by name', async () => {
    const evil = new Uint8Array([9, 9, 9])
    const path = writePackage({
      'collection.anki21': collection(),
      media: strToU8(JSON.stringify({ 0: '../../evil', '../../evil': 'x.png', 'collection.anki21': 'y.png' })),
      0: PNG,
      '../../evil': evil
    })
    const contents = await readPackage(path, {}, { tempDir: temp })
    expect(contents.media.map(({ index, name }) => ({ index, name }))).toEqual([{ index: '0', name: '../../evil' }])
    expect(Array.from(await contents.media[0].read())).toEqual(Array.from(PNG))
    expect(contents.missingMedia).toEqual([])
    expect(existsSync(resolve(temp, '../../evil'))).toBe(false)
    expect(existsSync(resolve(temp, '../evil'))).toBe(false)
    expect(existsSync(resolve(work, 'evil'))).toBe(false)
    tempIsEmpty()
  })

  it('reports a media file that is damaged when it is read', async () => {
    const zip = zipSync({ 'collection.anki21': collection(), media: strToU8(JSON.stringify({ 0: 'a.png' })), 0: PNG }, { level: 0 })
    const contents = await readPackage(writePackage(patchDeclaredSize(zip, '0', PNG.length - 2)), {}, { tempDir: temp })
    const err = await refusal(contents.media[0].read())
    expect(err.code).toBe('damaged')
  })

  it('reads each card’s scheduling state and when the collection was created', async () => {
    const tweak = `UPDATE col SET crt = 1600000000;
      UPDATE cards SET ivl = 12, due = 1234, reps = 7, lapses = 2 WHERE id = 1700000003000;
      UPDATE cards SET ivl = -600, due = 1700000999 WHERE id = 1700000005000`
    const contents = await readPackage(writePackage({ 'collection.anki21': collection({ tweak }) }), {}, { tempDir: temp })
    expect(contents.createdAt).toBe(1600000000)
    expect(contents.cards.map(({ ivl, due, reps, lapses }) => ({ ivl, due, reps, lapses }))).toEqual([
      { ivl: 12, due: 1234, reps: 7, lapses: 2 },
      unscheduled,
      { ivl: -600, due: 1700000999, reps: 0, lapses: 0 }
    ])
  })

  it('reads a NULL guid, field list or tag list as empty text', async () => {
    const tweak = 'UPDATE notes SET guid = NULL, flds = NULL, tags = NULL WHERE id = 1700000001000'
    const contents = await readPackage(writePackage({ 'collection.anki21': collection({ tweak }) }), {}, { tempDir: temp })
    expect(contents.notes[0]).toMatchObject({ guid: '', fields: [''], tags: [] })
  })

  describe('collection reader process', () => {
    it('gives a collection 30 s plus a little per MB, up to a cap', () => {
      expect(collectionTimeoutMs(0)).toBe(30_000)
      expect(collectionTimeoutMs(100 * 1024 * 1024)).toBe(50_000)
      expect(collectionTimeoutMs(DEFAULT_PACKAGE_LIMITS.maxUncompressedBytes)).toBeLessThanOrEqual(5 * 60_000)
      expect(collectionTimeoutMs(10 * DEFAULT_PACKAGE_LIMITS.maxUncompressedBytes)).toBe(5 * 60_000)
    })

    it('refuses as damaged, within its time limit, a schema table fanned out on page 1', async () => {
      const path = endlessSchemaPackage()
      const pids: number[] = []
      const timing = fromReaderStart()
      const onReaderStart = (pid: number): void => {
        pids.push(pid)
        timing.onReaderStart()
      }
      const err = await refusal(readPackage(path, {}, { tempDir: temp, collectionTimeoutMs: 3000, onReaderStart }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/takes too long to read/)
      // From the reader's start, which comes after its 3 s limit has started; without the limit it would never end.
      expect(timing.elapsed()).toBeLessThan(8000)
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      tempIsEmpty()
    })

    it('refuses as damaged a read whose reader never answers, and stops the reader', async () => {
      const pids: number[] = []
      const err = await withReaderScript('setInterval(() => {}, 1000)', () =>
        refusal(
          readPackage(writePackage(standardPackage()), {}, { tempDir: temp, collectionTimeoutMs: 500, onReaderStart: (pid) => pids.push(pid) })
        )
      )
      expect(err.code).toBe('damaged')
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      tempIsEmpty()
    })

    it('refuses as damaged a reader that can’t be started, and leaves no listener behind', async () => {
      const exitListeners = process.listenerCount('exit')
      const started = Date.now()
      const err = await withEnv('VR_COLLECTION_READER_EXEC', join(work, 'no-such-binary'), () =>
        refusal(readPackage(writePackage(standardPackage()), {}, { tempDir: temp, collectionTimeoutMs: 10_000 }))
      )
      expect(err.code).toBe('damaged')
      expect((err.cause as NodeJS.ErrnoException).code).toBe('ENOENT')
      expect(Date.now() - started).toBeLessThan(5000)
      expect(process.listenerCount('exit')).toBe(exitListeners)
      tempIsEmpty()
    })

    it('passes on an error that is not the package’s, such as a missing reader script', async () => {
      const e = await withEnv('VR_COLLECTION_READER', join(work, 'missing-reader.js'), () =>
        readPackage(writePackage(standardPackage()), {}, { tempDir: temp }).then(
          () => null,
          (err: unknown) => err
        )
      )
      expect(e).toBeInstanceOf(Error)
      expect(e).not.toBeInstanceOf(PackageError)
      expect((e as Error).message).toMatch(/collection reader is missing/)
      tempIsEmpty()
    })

    it('stops a read when its signal aborts, and stops the reader', async () => {
      const controller = new AbortController()
      const pids: number[] = []
      const exitListeners = process.listenerCount('exit')
      let abortedAt = 0
      const err = await refusal(
        readPackage(endlessSchemaPackage(), {}, {
          tempDir: temp,
          collectionTimeoutMs: 60_000,
          signal: controller.signal,
          onReaderStart: (pid) => {
            pids.push(pid)
            setTimeout(() => {
              abortedAt = Date.now()
              controller.abort()
            }, 200)
          }
        })
      )
      expect(err.code).toBe('cancelled')
      // Timed from the abort, not the start (starting the reader under a loaded parallel run took over 5 s once);
      // without the abort this read would run to its 60 s limit.
      expect(Date.now() - abortedAt).toBeLessThan(3000)
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      expect(process.listenerCount('exit')).toBe(exitListeners)
      tempIsEmpty()
    })

    it('does not start a read whose signal has already aborted', async () => {
      const controller = new AbortController()
      controller.abort()
      const pids: number[] = []
      const err = await refusal(
        readPackage(writePackage(standardPackage()), {}, { tempDir: temp, signal: controller.signal, onReaderStart: (pid) => pids.push(pid) })
      )
      expect(err.code).toBe('cancelled')
      expect(pids).toEqual([])
      tempIsEmpty()
    })

    it('refuses as damaged a read whose reader dies', async () => {
      const err = await withReaderScript('process.exit(3)', () => refusal(readPackage(writePackage(standardPackage()), {}, { tempDir: temp })))
      expect(err.code).toBe('damaged')
      expect((err.cause as Error).message).toMatch(/exited/)
      tempIsEmpty()
    })
  })

  describe('file-system failures', () => {
    it('reports a temporary folder that cannot be made as an io error', async () => {
      const notAFolder = join(work, 'file')
      writeFileSync(notAFolder, '')
      const err = await refusal(readPackage(writePackage(standardPackage()), {}, { tempDir: notAFolder }))
      expect(err.code).toBe('io')
      expect(err.message).toMatch(/temporary folder/)
      expect(err.cause).toBeInstanceOf(Error)
    })

    it('reports media read after the package was moved as an io error', async () => {
      const path = writePackage(standardPackage())
      const contents = await readPackage(path, {}, { tempDir: temp })
      renameSync(path, join(work, 'moved.apkg'))
      const err = await refusal(contents.media[0].read())
      expect(err.code).toBe('io')
      expect(err.message).toMatch(/moved or deleted/)
    })

    it('removes temporary folders left over from earlier reads, but not recent ones', async () => {
      const stale = join(temp, 'vr-package-stale')
      const recent = join(temp, 'vr-package-recent')
      const other = join(temp, 'not-ours')
      for (const d of [stale, recent, other]) mkdirSync(d)
      writeFileSync(join(stale, 'collection.db'), 'x')
      const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
      utimesSync(stale, old, old)
      utimesSync(other, old, old)
      await readPackage(writePackage(standardPackage()), {}, { tempDir: temp })
      expect(existsSync(stale)).toBe(false)
      expect(existsSync(recent)).toBe(true)
      expect(existsSync(other)).toBe(true)
      await sweepStalePackageTemp(join(work, 'missing'))
    })
  })

  it('does not depend on the study database', () => {
    const dir = resolve(__dirname)
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      const source = readFileSync(join(dir, file), 'utf8')
      expect(source, file).not.toMatch(/from '(\.\.\/)+(db|services|context)/)
    }
  })
})

// Newer format: a schema-18 collection, compressed with the test encoder in ./testing/encode.

interface NewerFixture extends Fixture {
  /** Replaces the note types' config blobs (by note type id). */
  noteTypeConfig?: Record<number, Uint8Array>
  /** Deck ids to mark filtered. */
  filtered?: number[]
}

const noteTypeConfigs: Record<number, Uint8Array> = {
  // Standard: kind 0 is protobuf's default, so it is left out; css is field 3.
  [BASIC_ID]: pbMessage(pbBytes(3, '.card { color: black }')),
  [CLOZE_ID]: pbMessage(pbInt(1, 1), pbBytes(3, '.cloze { font-weight: bold }'))
}

/** A schema-18 collection file's bytes with the same content as `collection(f)`, uncompressed. */
function newerCollection(f: NewerFixture = {}): Uint8Array {
  const data = { ...defaultFixture, ver: 18, ...f }
  const file = join(work, `col18-${Math.random().toString(36).slice(2)}.db`)
  const db = new Database(file)
  db.pragma('page_size = 4096')
  db.pragma('journal_mode = DELETE')
  // As the newer format declares them, except that `unicase` (which this SQLite doesn't have) is put in afterwards.
  db.exec(`
    CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null,
      ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null,
      models text not null, decks text not null, dconf text not null, tags text not null);
    CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null,
      usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null,
      flags integer not null, data text not null);
    CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null,
      mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null,
      ivl integer not null, factor integer not null, reps integer not null, lapses integer not null,
      left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
    CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null,
      ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
    CREATE TABLE deck_config (id integer PRIMARY KEY NOT NULL, name text NOT NULL COLLATE NOCASE,
      mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL);
    CREATE TABLE config (KEY text NOT NULL PRIMARY KEY, usn integer NOT NULL, mtime_secs integer NOT NULL,
      val blob NOT NULL) without rowid;
    CREATE TABLE fields (ntid integer NOT NULL, ord integer NOT NULL, name text NOT NULL COLLATE NOCASE,
      config blob NOT NULL, PRIMARY KEY (ntid, ord)) without rowid;
    CREATE UNIQUE INDEX idx_fields_name_ntid ON fields (name, ntid);
    CREATE TABLE templates (ntid integer NOT NULL, ord integer NOT NULL, name text NOT NULL COLLATE NOCASE,
      mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL, PRIMARY KEY (ntid, ord)) without rowid;
    CREATE UNIQUE INDEX idx_templates_name_ntid ON templates (name, ntid);
    CREATE TABLE notetypes (id integer NOT NULL PRIMARY KEY, name text NOT NULL COLLATE NOCASE,
      mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL);
    CREATE UNIQUE INDEX idx_notetypes_name ON notetypes (name);
    CREATE TABLE decks (id integer PRIMARY KEY NOT NULL, name text NOT NULL COLLATE NOCASE,
      mtime_secs integer NOT NULL, usn integer NOT NULL, common blob NOT NULL, kind blob NOT NULL);
    CREATE UNIQUE INDEX idx_decks_name ON decks (name);
    CREATE TABLE tags (tag text NOT NULL PRIMARY KEY COLLATE NOCASE, usn integer NOT NULL,
      collapsed boolean NOT NULL, config blob NULL) without rowid;
    CREATE TABLE graves (oid integer NOT NULL, type integer NOT NULL, usn integer NOT NULL,
      PRIMARY KEY (oid, type)) WITHOUT ROWID;
  `)
  db.prepare("INSERT INTO col VALUES (1, 0, 0, 0, ?, 0, 0, 0, '', '', '', '', '')").run(data.ver)
  db.prepare('INSERT INTO config VALUES (?, 0, 0, ?)').run('schedVer', Buffer.from('2'))
  db.prepare('INSERT INTO config VALUES (?, 0, 0, ?)').run('curDeck', Buffer.from('1'))
  db.transaction(() => {
    for (const m of Object.values(models)) {
      const config = f.noteTypeConfig?.[m.id] ?? noteTypeConfigs[m.id]
      db.prepare('INSERT INTO notetypes VALUES (?, ?, 0, 0, ?)').run(m.id, m.name, config)
      for (const fld of m.flds) db.prepare('INSERT INTO fields VALUES (?, ?, ?, ?)').run(m.id, fld.ord, fld.name, pbMessage())
      for (const t of m.tmpls) {
        const config = pbMessage(pbBytes(1, t.qfmt), pbBytes(2, t.afmt))
        db.prepare('INSERT INTO templates VALUES (?, ?, ?, 0, 0, ?)').run(m.id, t.ord, t.name, config)
      }
    }
    for (const d of Object.values(decks)) {
      const kind = f.filtered?.includes(d.id) ? pbBytes(2, pbMessage(pbInt(2, 1))) : pbBytes(1, pbMessage())
      db.prepare('INSERT INTO decks VALUES (?, ?, 0, 0, ?, ?)').run(d.id, d.name.split('::').join('\x1f'), pbMessage(), kind)
    }
    for (const [id, mid, flds, tags] of data.notes) {
      db.prepare('INSERT INTO notes VALUES (?, ?, ?, 0, 0, ?, ?, 0, 0, 0, ?)').run(id, `g${id}`, mid, tags, flds, '')
    }
    for (const [id, nid, did, ord, queue, type] of data.cards) {
      db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, 0, 0, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)').run(id, nid, did, ord, type, queue, '')
    }
    for (const [id, cid, ease, type, time] of data.revlog) {
      db.prepare('INSERT INTO revlog VALUES (?, ?, 0, ?, 0, 0, 0, ?, ?)').run(id, cid, ease, time, type)
    }
  })()
  if (f.tweak) db.exec(f.tweak)
  // Put the real collation name in, as the newer format has it.
  db.unsafeMode(true)
  db.pragma('writable_schema = ON')
  db.prepare("UPDATE sqlite_master SET sql = replace(sql, 'COLLATE NOCASE', 'COLLATE unicase') WHERE sql LIKE '%COLLATE NOCASE%'").run()
  db.pragma('writable_schema = OFF')
  db.close()
  return readFileSync(file)
}

const sha1 = (bytes: Uint8Array): Uint8Array => createHash('sha1').update(bytes).digest()

/** A newer-format media list (before compression). */
const mediaEntries = (...entries: { name: string; size: number; sha1?: Uint8Array; zipName?: number }[]): Uint8Array =>
  pbMessage(
    ...entries.map((e) =>
      pbBytes(
        1,
        pbMessage(
          pbBytes(1, e.name),
          pbInt(2, e.size),
          ...(e.sha1 ? [pbBytes(3, e.sha1)] : []),
          ...(e.zipName !== undefined ? [pbInt(255, e.zipName)] : [])
        )
      )
    )
  )

const packageMeta = (version: number): Uint8Array => pbMessage(pbInt(1, version))

/** A newer-format package's zip entries: compressed collection, compressed media list and media, placeholder. */
const newerPackage = (f: NewerFixture = {}): Zippable => ({
  'collection.anki2': collection({ notes: [[1, BASIC_ID, 'Please update to the latest version\x1f', '']], cards: [], revlog: [] }),
  'collection.anki21b': zstdFrame(newerCollection(f), { blocks: 'literals', checksum: true }),
  media: zstdFrame(mediaEntries({ name: 'map.png', size: PNG.length, sha1: sha1(PNG) }), { contentSize: true }),
  0: zstdFrame(PNG),
  meta: packageMeta(3)
})

/** Already-compressed entries are stored, as the newer format does. */
const writeNewer = (entries: Zippable, name = 'newer.apkg'): string => writePackage(zipSync(entries, { level: 0 }), name)

/** Contents without the media readers, for comparing two reads. */
const comparable = ({ media, ...rest }: Awaited<ReturnType<typeof readPackage>>): object => ({
  ...rest,
  media: media.map(({ index, name, size }) => ({ index, name, size }))
})

describe('readPackage: newer format', () => {
  it('reads the same contents as the older format holding the same content', async () => {
    expect(Buffer.from(newerCollection()).toString('latin1')).toContain('COLLATE unicase')
    const older = await readPackage(writePackage(standardPackage()), {}, { tempDir: temp })
    const newer = await readPackage(writeNewer(newerPackage()), {}, { tempDir: temp })

    expect(newer.format).toBe('newer')
    expect(older.format).toBe('legacy')
    expect({ ...comparable(newer), format: 'legacy' }).toEqual(comparable(older))
    expect(newer.noteTypes.map((t) => t.isCloze)).toEqual([false, true])
    expect(newer.decks).toContainEqual({ id: DECK_CHILD, name: 'Languages::French', filtered: false })
    expect(newer.schedulerVersion).toBe(2)
    expect(Array.from(await newer.media[0].read())).toEqual(Array.from(await older.media[0].read()))
    tempIsEmpty()
  })

  it('prefers the newer collection over the placeholder and the older-format collections', async () => {
    const path = writeNewer({ ...newerPackage(), 'collection.anki21': collection({ notes: [[1, BASIC_ID, 'old\x1fold', '']], cards: [], revlog: [] }) })
    const contents = await readPackage(path, {}, { tempDir: temp })
    expect(contents.format).toBe('newer')
    expect(contents.notes.map((n) => n.fields[0])).toEqual(['bonjour', 'Paris is the {{c1::capital}} of {{c2::France}}'])
    expect(contents.cards).toHaveLength(3)
  })

  it('reads a package without a media list or package information', async () => {
    const { media: _m, 0: _0, meta: _meta, ...rest } = newerPackage()
    const contents = await readPackage(writeNewer(rest), {}, { tempDir: temp })
    expect(contents.media).toEqual([])
    expect(contents.cards).toHaveLength(3)
  })

  it('falls back to cloze markers in the first field when a note type’s settings can’t be read', async () => {
    const broken = Uint8Array.from([0x0a, 0x09, 1]) // a length past the end
    const contents = await readPackage(
      writeNewer(newerPackage({ noteTypeConfig: { [BASIC_ID]: broken, [CLOZE_ID]: broken } })),
      {},
      { tempDir: temp }
    )
    expect(contents.noteTypes.map(({ id, isCloze }) => ({ id, isCloze }))).toEqual([
      { id: BASIC_ID, isCloze: false },
      { id: CLOZE_ID, isCloze: true }
    ])
  })

  it('marks filtered decks', async () => {
    const contents = await readPackage(writeNewer(newerPackage({ filtered: [DECK_PARENT] })), {}, { tempDir: temp })
    expect(contents.decks.find((d) => d.id === DECK_PARENT)?.filtered).toBe(true)
    expect(contents.decks.find((d) => d.id === DECK_CHILD)?.filtered).toBe(false)
  })

  it('lists media missing from the package and uses a media file’s legacy zip name', async () => {
    const path = writeNewer({
      ...newerPackage(),
      media: zstdFrame(
        mediaEntries({ name: 'gone.png', size: 3, zipName: 7 }, { name: 'map.png', size: PNG.length, sha1: sha1(PNG), zipName: 0 })
      )
    })
    const contents = await readPackage(path, {}, { tempDir: temp })
    expect(contents.media.map(({ index, name }) => ({ index, name }))).toEqual([{ index: '0', name: 'map.png' }])
    expect(contents.missingMedia).toEqual(['gone.png'])
    expect(Array.from(await contents.media[0].read())).toEqual(Array.from(PNG))
  })

  describe('bounded decompression', () => {
    it('refuses a small collection that decompresses past the uncompressed limit', async () => {
      const path = writeNewer({ ...newerPackage(), 'collection.anki21b': rleFrame(0, 8 * 1024 * 1024) })
      const err = await refusal(readPackage(path, { maxUncompressedBytes: 1024 * 1024 }, { tempDir: temp }))
      expect(err.code).toBe('too_large')
      expect(err.message).toMatch(/unpack to more than 1 MB/)
      tempIsEmpty()
    })

    it('refuses at once a collection that declares a size past the limit', async () => {
      const path = writeNewer({ ...newerPackage(), 'collection.anki21b': rleFrame(0, 1024, { contentSize: 2 * 1024 * 1024 * 1024 }) })
      const started = Date.now()
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('too_large')
      // Measured around the read: about 70 ms alone, about 0.4 s with four full suites running at once (load average
      // 16 on 4 cores). Trusting the declared size would mean allocating or decoding 2 GB before refusing, far longer
      // than this.
      expect(Date.now() - started).toBeLessThan(5000)
      tempIsEmpty()
    })

    it('counts the media’s sizes against the uncompressed limit', async () => {
      const big = zstdFrame(mediaEntries({ name: 'huge.png', size: 2 * 1024 * 1024 * 1024 }))
      const err = await refusal(readPackage(writeNewer({ ...newerPackage(), media: big }), {}, { tempDir: temp }))
      expect(err.code).toBe('too_large')

      // Within the limit alone, but not together with the collection.
      const size = newerCollection().length
      const near = zstdFrame(mediaEntries({ name: 'map.png', size: 1024 * 1024 - size + 1 }))
      const err2 = await refusal(readPackage(writeNewer({ ...newerPackage(), media: near }), { maxUncompressedBytes: 1024 * 1024 }, { tempDir: temp }))
      expect(err2.code).toBe('too_large')
      tempIsEmpty()
    })

    it('refuses a media list that decompresses past its size cap', async () => {
      const path = writeNewer({ ...newerPackage(), media: rleFrame(0, MAX_MEDIA_LIST_BYTES + 1) })
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/media list is too large/)
      tempIsEmpty()
    })

    it('refuses a media list with more media files than the entry limit', async () => {
      const many = Array.from({ length: 20 }, (_, i) => ({ name: `${i}.png`, size: 1 }))
      const path = writeNewer({ ...newerPackage(), media: zstdFrame(mediaEntries(...many)) })
      const err = await refusal(readPackage(path, { maxEntries: 10 }, { tempDir: temp }))
      expect(err.code).toBe('too_many_entries')
      expect(err.message).toMatch(/lists too many media files/)
      tempIsEmpty()
    })

    it('refuses a media file that decompresses past, or short of, its listed size', async () => {
      const over = await readPackage(writeNewer({ ...newerPackage(), 0: rleFrame(1, 64 * 1024 * 1024) }), {}, { tempDir: temp })
      const err = await refusal(over.media[0].read())
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/more than its listed size/)

      const short = await readPackage(writeNewer({ ...newerPackage(), 0: zstdFrame(PNG.subarray(0, 4)) }), {}, { tempDir: temp })
      expect((await refusal(short.media[0].read())).message).toMatch(/shorter than its listed size/)
    })

    it('refuses a stream that asks for a window over 8 MB', async () => {
      const path = writeNewer({ ...newerPackage(), 'collection.anki21b': zstdFrame(newerCollection(), { windowLog: 24 }) })
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/too much memory/)
      tempIsEmpty()
    })

    it('decodes a media file whose frame asks for a window larger than its listed size within that size', async () => {
      const contents = await readPackage(writeNewer({ ...newerPackage(), 0: zstdFrame(PNG, { windowLog: 27 }) }), {}, { tempDir: temp })
      expect(Array.from(await contents.media[0].read())).toEqual(Array.from(PNG))

      // Many one-byte blocks in a large-window frame: stopped at the listed size, quickly.
      const tiny = new Uint8Array(6 + 100_000 * 4)
      tiny.set([0x28, 0xb5, 0x2f, 0xfd, 0, (27 - 10) << 3])
      for (let k = 0; k < 100_000; k++) tiny.set([(1 << 3) | (k === 99_999 ? 1 : 0), 0, 0, 0x41], 6 + 4 * k)
      const bomb = await readPackage(writeNewer({ ...newerPackage(), 0: tiny }), {}, { tempDir: temp })
      const started = Date.now()
      const err = await refusal(bomb.media[0].read())
      expect(err.code).toBe('damaged')
      expect(Date.now() - started).toBeLessThan(1000)
    })

  })

  describe('decoding worker', () => {
    /**
     * Longest gap allowed between this thread's ticks. A decode on this thread couldn't be stopped by its time limit
     * (the timer needs this thread), so it would stall the thread for the whole bomb: about 150 s. A free thread's
     * gaps are a few ms alone, but other processes' turns stretch them: up to 282 ms seen with four suites and four
     * CPU burners on 4 cores. 2 s keeps a wide margin on both sides.
     */
    const MAX_TICK_GAP_MS = 2000
    /** Calls `fn`, returning its result and the longest gap between this thread's 5 ms ticks meanwhile. */
    async function withTicks<T>(fn: () => Promise<T>): Promise<{ result: T; maxGap: number }> {
      let last = Date.now()
      let maxGap = 0
      const timer = setInterval(() => {
        const now = Date.now()
        maxGap = Math.max(maxGap, now - last)
        last = now
      }, 5)
      try {
        const result = await fn()
        maxGap = Math.max(maxGap, Date.now() - last)
        return { result, maxGap }
      } finally {
        clearInterval(timer)
      }
    }

    const bombCases: [string, (bomb: Uint8Array) => Zippable][] = [
      ['media list', (bomb) => ({ ...newerPackage(), media: bomb })],
      ['collection', (bomb) => ({ ...newerPackage(), 'collection.anki21b': bomb })]
    ]
    for (const [where, pkg] of bombCases) {
      it(`refuses a sequence bomb in the ${where} within its time limit, without blocking this thread`, async () => {
        const exits: number[] = []
        let started = 0
        const path = writeNewer(pkg(sequenceBomb()))
        const { result: err, maxGap } = await withTicks(() =>
          refusal(
            readPackage(path, {}, {
              tempDir: temp,
              decodeTimeoutMs: 500,
              onDecodeWorker: { start: () => (started = Date.now()), exit: (id) => exits.push(id) }
            })
          )
        )
        expect(err.code).toBe('unsupported')
        expect(err.message).toMatch(/takes too long to unpack/)
        // Refused within 2 s of the worker starting: its time limit is 500 ms here, while without it the decode would
        // run to the 5 s default or longer. The extra time is room for a loaded full-suite run.
        expect(Date.now() - started).toBeLessThan(2000)
        expect(maxGap).toBeLessThan(MAX_TICK_GAP_MS)
        await expect.poll(() => exits.length).toBe(1)
        tempIsEmpty()
      })
    }

    it('refuses a sequence bomb in a media file within its time limit', async () => {
      // The package's own decodes (media list, collection) keep a generous limit, which only guards against a hang: a
      // tight one would also time them out on a loaded machine, before the media read began. The media read alone
      // gets the 500 ms limit, which the bomb always outlasts (it runs to the 5 s default or longer without one).
      let started = 0
      const contents = await readPackage(
        writeNewer({ ...newerPackage(), 0: sequenceBomb() }),
        {},
        { tempDir: temp, decodeTimeoutMs: 60_000, onDecodeWorker: { start: () => (started = Date.now()) } }
      )
      // Timed from the read, or from its decode worker's start if the package's worker has gone idle meanwhile.
      started = Date.now()
      const { result: err, maxGap } = await withTicks(() => refusal(contents.media[0].read({ timeoutMs: 500 })))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/takes too long to unpack/)
      // Refused within 2 s, as the bomb cases above: the limit is 500 ms; the rest is room for a loaded full-suite run.
      expect(Date.now() - started).toBeLessThan(2000)
      expect(maxGap).toBeLessThan(MAX_TICK_GAP_MS)
    }, 90_000)

    it('gives every decode a time limit that grows with its output cap', () => {
      expect(decodeTimeoutMs(0)).toBe(5_000)
      expect(decodeTimeoutMs(64 * 1024 * 1024)).toBe(6_000)
      expect(decodeTimeoutMs(1024 * 1024 * 1024)).toBe(21_000)
      expect(decodeTimeoutMs(1024 ** 4)).toBe(5 * 60_000)
    })

    it('stops the worker at once when the read is cancelled during a long decode', async () => {
      const controller = new AbortController()
      const exits: number[] = []
      let abortedAt = 0
      const err = await refusal(
        readPackage(writeNewer({ ...newerPackage(), media: sequenceBomb() }), {}, {
          tempDir: temp,
          decodeTimeoutMs: 60_000,
          signal: controller.signal,
          onDecodeWorker: {
            start: () =>
              setTimeout(() => {
                abortedAt = Date.now()
                controller.abort()
              }, 200),
            exit: (id) => exits.push(id)
          }
        })
      )
      expect(err.code).toBe('cancelled')
      // Aborting terminates the worker at once; without that the decode would run to its 60 s limit. 1 s leaves room
      // for a loaded full-suite run's timer delays.
      expect(Date.now() - abortedAt).toBeLessThan(1000)
      await expect.poll(() => exits.length, { timeout: 1000 }).toBe(1)
      tempIsEmpty()
    })

    const crashes: [string, string][] = [
      ['exits', "require('node:worker_threads').parentPort.on('message', (m) => { if (m.type === 'input') process.exit(3) })"],
      ['throws', "require('node:worker_threads').parentPort.on('message', (m) => { if (m.type === 'input') throw new Error('boom') })"],
      ['never answers', 'setInterval(() => {}, 1000)']
    ]
    for (const [what, source] of crashes) {
      it(`refuses as damaged, and removes the temporary files, when the worker ${what}`, async () => {
        const script = join(work, `worker-${Math.random().toString(36).slice(2)}.cjs`)
        writeFileSync(script, source)
        const { media: _m, 0: _0, ...noMedia } = newerPackage()
        // Without a media list the collection is the first decode, so the temporary folder exists during it.
        const err = await withEnv('VR_ZSTD_WORKER', script, () =>
          refusal(readPackage(writeNewer(noMedia), {}, { tempDir: temp, decodeTimeoutMs: what === 'never answers' ? 500 : 10_000 }))
        )
        expect(err.code).toBe(what === 'never answers' ? 'unsupported' : 'damaged')
        tempIsEmpty()
      })
    }

    it('passes on a missing worker script as a broken build, not a damaged package', async () => {
      const e = await withEnv('VR_ZSTD_WORKER', join(work, 'missing-worker.js'), () =>
        readPackage(writeNewer(newerPackage()), {}, { tempDir: temp }).then(
          () => null,
          (err: unknown) => err
        )
      )
      expect(e).toBeInstanceOf(Error)
      expect(e).not.toBeInstanceOf(PackageError)
      tempIsEmpty()
    })

    it('uses one worker for the whole read and its media, and stops it when idle', async () => {
      const files = Array.from({ length: 5 }, (_, i) => Uint8Array.from([i, ...PNG]))
      const entries: Zippable = {
        ...newerPackage(),
        media: zstdFrame(mediaEntries(...files.map((f, i) => ({ name: `${i}.png`, size: f.length, sha1: sha1(f) }))))
      }
      files.forEach((f, i) => (entries[String(i)] = zstdFrame(f)))
      const starts: number[] = []
      const exits: number[] = []
      const contents = await readPackage(writeNewer(entries), {}, {
        tempDir: temp,
        onDecodeWorker: { start: (id) => starts.push(id), exit: (id) => exits.push(id) }
      })
      const read = await Promise.all(contents.media.map((m) => m.read()))
      expect(read.map((b) => Array.from(b))).toEqual(files.map((f) => Array.from(f)))
      expect(starts).toHaveLength(1)
      await expect.poll(() => exits.length, { timeout: 5000 }).toBe(1)
      // A later read starts a fresh worker.
      expect(Array.from(await contents.media[0].read())).toEqual(Array.from(files[0]))
      expect(starts).toHaveLength(2)
    })
  })

  describe('damaged packages', () => {
    it('refuses a corrupt or cut-short compressed collection', async () => {
      const good = zstdFrame(newerCollection())
      const corrupt = Uint8Array.from(good)
      // The first block header (after the 4-byte magic, frame header byte and window byte): reserved type, huge size.
      corrupt[6] = 0xff
      corrupt[7] = 0xff
      corrupt[8] = 0xff
      for (const bytes of [good.subarray(0, good.length - 100), corrupt, strToU8('SQLite format 3\0 but not compressed')]) {
        const err = await refusal(readPackage(writeNewer({ ...newerPackage(), 'collection.anki21b': bytes }), {}, { tempDir: temp }))
        expect(err.code).toBe('damaged')
        expect(err.message).toMatch(/card collection can’t be unpacked/)
        tempIsEmpty()
      }
    })

    it('refuses a media list that can’t be decompressed or decoded', async () => {
      const cases = [
        strToU8(JSON.stringify({ 0: 'map.png' })),
        zstdFrame(Uint8Array.from([0x0a, 0x7f, 1, 2])),
        zstdFrame(pbMessage(pbBytes(1, Uint8Array.from([0x0a, 0x02, 0xff, 0xfe])))) // name isn't UTF-8
      ]
      for (const media of cases) {
        const err = await refusal(readPackage(writeNewer({ ...newerPackage(), media }), {}, { tempDir: temp }))
        expect(err.code).toBe('damaged')
        expect(err.message).toMatch(/media list can’t be (unpacked|read)/)
        tempIsEmpty()
      }
    })

    it('refuses a media file that fails its checksum or can’t be decompressed', async () => {
      const other = Uint8Array.from(PNG).reverse()
      const bad = await readPackage(writeNewer({ ...newerPackage(), 0: zstdFrame(other) }), {}, { tempDir: temp })
      expect((await refusal(bad.media[0].read())).message).toMatch(/fails its checksum/)

      const raw = await readPackage(writeNewer({ ...newerPackage(), 0: PNG }), {}, { tempDir: temp })
      expect((await refusal(raw.media[0].read())).message).toMatch(/media file inside it can’t be unpacked/)
    })

    it('refuses a template whose settings can’t be read', async () => {
      const tweak = "UPDATE templates SET config = x'0a7f'"
      const err = await refusal(readPackage(writeNewer(newerPackage({ tweak })), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/note types can’t be read/)
      tempIsEmpty()
    })

    const hostile: [string, string][] = [
      ['a view named notetypes', "DROP TABLE notetypes; CREATE VIEW notetypes AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT x AS id, '' AS name, x'' AS config FROM c"],
      ['a view named notes', "DROP TABLE notes; CREATE VIEW notes AS SELECT 1 AS id, '' AS guid, 1 AS mid, '' AS flds, '' AS tags"],
      ['a trigger', 'CREATE TRIGGER t AFTER INSERT ON decks BEGIN SELECT 1; END'],
      ['a generated column', 'ALTER TABLE decks ADD COLUMN g integer GENERATED ALWAYS AS (length(name)) VIRTUAL'],
      ['a missing config table', 'DROP TABLE config']
    ]
    for (const [what, tweak] of hostile) {
      it(`refuses ${what} promptly as damaged`, async () => {
        const path = writeNewer(newerPackage({ tweak }))
        const timing = fromReaderStart()
        const err = await refusal(readPackage(path, {}, { tempDir: temp, onReaderStart: timing.onReaderStart }))
        expect(err.code).toBe('damaged')
        expect(err.message).toMatch(/unexpected structure/)
        // Measured from the reader's start: about 110-150 ms alone, under 0.7 s with four full suites running at once
        // (load average 16 on 4 cores). An endless view that was queried would run to the 30 s collection time limit
        // instead.
        expect(timing.elapsed()).toBeLessThan(10_000)
        tempIsEmpty()
      })
    }

    it('refuses a corrupt decompressed collection', async () => {
      const many = Array.from({ length: 20_000 }, (_, i) => [i + 1, 1700000001000, DECK_CHILD, 0, 0, 0] as [number, number, number, number, number, number])
      const bytes = newerCollection({ cards: many })
      // Corrupt a page in the middle of the file: quick_check must catch it.
      const corrupted = Buffer.from(bytes)
      corrupted.fill(0x5a, 40 * 4096 + 8, 41 * 4096)
      const err = await refusal(readPackage(writeNewer({ ...newerPackage(), 'collection.anki21b': zstdFrame(corrupted) }), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/card collection is corrupted/)
      tempIsEmpty()
    })

    it('refuses a newer collection of another schema version', async () => {
      const err = await refusal(readPackage(writeNewer(newerPackage({ ver: 17 })), {}, { tempDir: temp }))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/collection version \(17\)/)
      tempIsEmpty()
    })

    it('stops at the time limit a decompressed collection whose structure can’t be loaded', async () => {
      const tweak = Array.from({ length: 400 }, (_, i) => `CREATE TABLE t${i} (id integer primary key, a text, b text, c text, d text);`).join('\n')
      const endless = collection({ tweak, corrupt: 'sqlite_master' })
      const pids: number[] = []
      const path = writeNewer({ ...newerPackage(), 'collection.anki21b': zstdFrame(endless) })
      const err = await refusal(readPackage(path, {}, { tempDir: temp, collectionTimeoutMs: 3000, onReaderStart: (pid) => pids.push(pid) }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/takes too long to read/)
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      tempIsEmpty()
    })
  })

  describe('package versions', () => {
    it('refuses a package version later than the newer format', async () => {
      const err = await refusal(readPackage(writeNewer({ ...newerPackage(), meta: packageMeta(4) }), {}, { tempDir: temp }))
      expect(err.code).toBe('newer_format')
      expect(err.message).toMatch(/newer package format than this app can read/)
      tempIsEmpty()
    })

    it('reads older-format packages that carry package information', async () => {
      const contents = await readPackage(writePackage({ ...standardPackage(), meta: packageMeta(2) }), {}, { tempDir: temp })
      expect(contents.format).toBe('legacy')
    })

    it('refuses package information that can’t be decoded', async () => {
      const err = await refusal(readPackage(writeNewer({ ...newerPackage(), meta: Uint8Array.from([0x08]) }), {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/package information can’t be read/)
      tempIsEmpty()
    })
  })
})
