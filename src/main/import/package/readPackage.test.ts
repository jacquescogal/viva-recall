import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PACKAGE_LIMITS, PackageError, readPackage } from './index'
import { collectionTimeoutMs } from './readCollectionInChild'
import { MAX_MEDIA_LIST_BYTES, sweepStalePackageTemp } from './readPackage'

// Fixture packages are built here with better-sqlite3 and fflate; no binary fixtures are committed.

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
  expect(err.message).toContain('deck package (.apkg)')
  expect(err.message).not.toMatch(/anki/i)
  return err
}

const tempIsEmpty = (): void => expect(readdirSync(temp)).toEqual([])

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
        const started = Date.now()
        const err = await refusal(readPackage(writePackage({ 'collection.anki21': collection({ tweak }) }), {}, { tempDir: temp }))
        expect(err.code).toBe('damaged')
        expect(err.message).toMatch(/unexpected structure/)
        expect(Date.now() - started).toBeLessThan(2000)
        tempIsEmpty()
      }, 5000)
    }
  })

  describe('corrupt collections', () => {
    const many = (n: number): NonNullable<Fixture['cards']> =>
      Array.from({ length: n }, (_, i) => [i + 1, 1700000001000, DECK_CHILD, 0, 0, 0] as [number, number, number, number, number, number])
    const manyReviews = (n: number): NonNullable<Fixture['revlog']> =>
      Array.from({ length: n }, (_, i) => [i + 1, 1700000003000, 3, 1, 1000] as [number, number, number, number, number])

    it('refuses promptly a cards table whose interior pages all point at one page', async () => {
      const started = Date.now()
      const path = writePackage({ 'collection.anki21': collection({ cards: many(20_000), corrupt: 'cards' }) })
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(Date.now() - started).toBeLessThan(5000)
      tempIsEmpty()
    }, 10_000)

    it('refuses promptly a review log whose interior pages all point at one page', async () => {
      const started = Date.now()
      const path = writePackage({ 'collection.anki21': collection({ revlog: manyReviews(20_000), corrupt: 'revlog' }) })
      const err = await refusal(readPackage(path, {}, { tempDir: temp }))
      expect(err.code).toBe('damaged')
      expect(Date.now() - started).toBeLessThan(5000)
      tempIsEmpty()
    }, 10_000)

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

  it('refuses a package in the newer format, even with a placeholder original collection', async () => {
    const path = writePackage({
      'collection.anki21b': new Uint8Array([0x28, 0xb5, 0x2f, 0xfd, 1, 2, 3]),
      'collection.anki2': collection({ notes: [], cards: [], revlog: [] }),
      media: new Uint8Array([0x28, 0xb5, 0x2f, 0xfd])
    })
    const err = await refusal(readPackage(path, {}, { tempDir: temp }))
    expect(err.code).toBe('newer_format')
    expect(err.message).toMatch(/newer package format that can’t be imported yet/)
    tempIsEmpty()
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
      const started = Date.now()
      const err = await refusal(readPackage(path, {}, { tempDir: temp, collectionTimeoutMs: 3000, onReaderStart: (pid) => pids.push(pid) }))
      expect(err.code).toBe('damaged')
      expect(err.message).toMatch(/takes too long to read/)
      expect(Date.now() - started).toBeLessThan(8000)
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      tempIsEmpty()
    }, 15_000)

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
      const started = Date.now()
      const err = await refusal(
        readPackage(endlessSchemaPackage(), {}, {
          tempDir: temp,
          collectionTimeoutMs: 60_000,
          signal: controller.signal,
          onReaderStart: (pid) => {
            pids.push(pid)
            setTimeout(() => controller.abort(), 200)
          }
        })
      )
      expect(err.code).toBe('cancelled')
      expect(Date.now() - started).toBeLessThan(5000)
      expect(pids).toHaveLength(1)
      expect(alive(pids[0])).toBe(false)
      expect(process.listenerCount('exit')).toBe(exitListeners)
      tempIsEmpty()
    }, 15_000)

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
