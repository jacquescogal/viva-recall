import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE } from '@shared/media'
import { mediaRef } from '@shared/richText'
import { memoryRepo } from '../testing/helpers'
import { MEDIA_UNSUPPORTED, MediaService, mediaResponse, mediaUrlHash, referencedHashesIn, sniffImage } from './media'

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** Signature-valid bytes of each type, with a distinguishing tail so each hashes differently. */
const png = (tail = 'png') => new Uint8Array([...PNG_SIG, ...Buffer.from(tail)])
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from('jpeg')])
const gif = () => new Uint8Array(Buffer.from('GIF89a-gif'))
const webp = () => new Uint8Array([...Buffer.from('RIFF'), 0x10, 0, 0, 0, ...Buffer.from('WEBPVP8 ')])
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

const NOW = new Date('2026-11-27T12:00:00Z')
const HOUR = 3_600_000

const temps: string[] = []
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'viva-media-'))
  temps.push(root)
  const dir = join(root, 'media')
  const repo = memoryRepo()
  const logs: string[] = []
  const media = new MediaService(repo, dir, (m) => logs.push(m))
  const rowCount = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM media').get() as { n: number }).n
  const files = () => (existsSync(dir) ? readdirSync(dir).sort() : [])
  return { root, dir, repo, media, rowCount, files, logs }
}

describe('referencedHashesIn', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(64))
  it('finds image references in plain texts, in strings anywhere in JSON, and in JSON that does not parse', () => {
    const found = referencedHashesIn([
      { kind: 'text', text: `Q ${mediaRef(a, 'x')}` },
      { kind: 'json', text: JSON.stringify({ options: [{ text: `opt ${mediaRef(b)}` }] }) },
      { kind: 'json', text: `{broken ${mediaRef(c)}` },
      { kind: 'text', text: 'no image' }
    ])
    expect([...found].sort()).toEqual([a, b, c])
    expect(found.has(d)).toBe(false)
  })

  it('is what the sweep uses for a repo’s texts', () => {
    const { repo, media } = setup()
    repo.createCard(repo.createDeck('d').id, `Q ${mediaRef(a)}`, `A ${mediaRef(b)}`)
    expect([...media.referencedHashes()].sort()).toEqual([a, b])
  })
})

describe('sniffImage', () => {
  it('detects each allowed type by its signature', () => {
    expect(sniffImage(png())).toBe('image/png')
    expect(sniffImage(jpeg())).toBe('image/jpeg')
    expect(sniffImage(gif())).toBe('image/gif')
    expect(sniffImage(new Uint8Array(Buffer.from('GIF87a....')))).toBe('image/gif')
    expect(sniffImage(webp())).toBe('image/webp')
  })

  it('refuses SVG, text, other RIFF files and truncated signatures', () => {
    expect(sniffImage(new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')))).toBeNull()
    expect(sniffImage(new Uint8Array(Buffer.from('<?xml version="1.0"?><svg/>')))).toBeNull()
    expect(sniffImage(new Uint8Array(Buffer.from('just text claiming image/png')))).toBeNull()
    expect(sniffImage(new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WAVE')]))).toBeNull()
    expect(sniffImage(new Uint8Array(PNG_SIG.slice(0, 7)))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
})

describe('MediaService.add', () => {
  it('stores PNG bytes added twice as one file and one row, returning the same hash', () => {
    const { media, dir, repo, rowCount, files } = setup()
    const bytes = png()
    const a = media.add(bytes, NOW)
    const b = media.add(bytes, new Date(NOW.getTime() + HOUR))
    expect(a).toBe(sha(bytes))
    expect(b).toBe(a)
    expect(files()).toEqual([a])
    expect(rowCount()).toBe(1)
    expect(new Uint8Array(readFileSync(join(dir, a)))).toEqual(bytes)
    // The second add refreshes the added time (the sweep's grace counts from it).
    expect(repo.getMedia(a)).toEqual({ hash: a, mime: 'image/png', bytes: bytes.byteLength, created_at: new Date(NOW.getTime() + HOUR).toISOString() })
  })

  it('stores each allowed type with its detected mime', () => {
    const { media } = setup()
    for (const [bytes, mime] of [
      [png(), 'image/png'],
      [jpeg(), 'image/jpeg'],
      [gif(), 'image/gif'],
      [webp(), 'image/webp']
    ] as const) {
      expect(media.get(media.add(bytes))?.mime).toBe(mime)
    }
  })

  it('refuses bytes that only claim to be an image, writing nothing', () => {
    const { media, rowCount, files } = setup()
    expect(() => media.add(new Uint8Array(Buffer.from('<svg onload="alert(1)"/>')))).toThrow(MEDIA_UNSUPPORTED)
    expect(() => media.add(new Uint8Array(Buffer.from('not an image')))).toThrow(MEDIA_UNSUPPORTED)
    expect(rowCount()).toBe(0)
    expect(files()).toEqual([])
  })

  it('refuses an image over 5 MB, writing nothing', () => {
    const { media, rowCount, files } = setup()
    const big = new Uint8Array(MEDIA_MAX_BYTES + 1)
    big.set(PNG_SIG)
    expect(() => media.add(big)).toThrow(MEDIA_TOO_LARGE)
    expect(rowCount()).toBe(0)
    expect(files()).toEqual([])
    const max = new Uint8Array(MEDIA_MAX_BYTES)
    max.set(PNG_SIG)
    expect(media.has(media.add(max))).toBe(true)
  })

  it('rewrites a stored file whose size is wrong, and leaves no temporary file', () => {
    const { media, dir, files } = setup()
    const bytes = png()
    const hash = media.add(bytes)
    writeFileSync(join(dir, hash), 'trunc')
    media.add(bytes)
    expect(new Uint8Array(readFileSync(join(dir, hash)))).toEqual(bytes)
    expect(files()).toEqual([hash])
  })
})

describe('MediaService.has / path', () => {
  it('needs both a row and a file', () => {
    const { media, dir, repo } = setup()
    const hash = media.add(png())
    expect(media.has(hash)).toBe(true)
    expect(media.path(hash)).toBe(join(dir, hash))
    rmSync(join(dir, hash))
    expect(media.has(hash)).toBe(false)
    const other = media.add(png('other'))
    repo.deleteMedia(other)
    expect(media.has(other)).toBe(false)
    expect(media.path('../study.db')).toBeNull()
  })
})

describe('mediaResponse', () => {
  it('serves a stored image with its mime, nosniff and a restrictive CSP', async () => {
    const { media } = setup()
    const bytes = gif()
    const hash = media.add(bytes)
    const res = mediaResponse(media, `vr-media://m/${hash}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/gif')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
  })

  it('gives 404 for an unknown hash, traversal, other hosts, queries and other methods, reading no file', () => {
    const { media, root, dir } = setup()
    const hash = media.add(png())
    // A file outside the media folder, and one inside it that is not a stored hash.
    writeFileSync(join(root, 'study.db'), 'secret')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'notes.txt'), 'secret')
    const read: string[] = []
    const spy = {
      get: (h: string) => media.get(h),
      path: (h: string) => {
        read.push(h)
        return media.path(h)
      }
    }
    // Well-formed but unknown: 404 without reading a file.
    expect(mediaResponse(spy, `vr-media://m/${'0'.repeat(64)}`).status).toBe(404)
    const urls = [
      'vr-media://m/../study.db',
      'vr-media://m/%2e%2e/study.db',
      `vr-media://m/..%2f${hash}`,
      `vr-media://m/x/../${hash}`,
      'vr-media://m/notes.txt',
      `vr-media://m/${hash.toUpperCase()}`,
      `vr-media://m/${hash}/`,
      `vr-media://m/${hash}?x=1`,
      `vr-media://m/${hash}#x`,
      `vr-media://other/${hash}`,
      `vr-media://user@m/${hash}`,
      `vr-media://m:81/${hash}`,
      `file:///${join(dir, hash)}`,
      'not a url'
    ]
    for (const url of urls) {
      expect(mediaResponse(spy, url).status, url).toBe(404)
      expect(mediaUrlHash(url), url).toBeNull()
    }
    expect(read).toEqual([])
    expect(mediaResponse(spy, `vr-media://m/${hash}`, 'POST').status).toBe(404)
    expect(mediaResponse(spy, `vr-media://m/${hash}`, 'HEAD').status).toBe(200)
  })

  it('gives 404 when the row exists but the file is gone', () => {
    const { media, dir } = setup()
    const hash = media.add(png())
    rmSync(join(dir, hash))
    expect(mediaResponse(media, `vr-media://m/${hash}`).status).toBe(404)
  })
})

describe('MediaService.sweep', () => {
  const age = (file: string, ms: number) => {
    const t = new Date(NOW.getTime() - ms)
    utimesSync(file, t, t)
  }

  it('removes only the old unreferenced image: a referenced one and a recent one stay', () => {
    const { media, repo, dir, rowCount, files } = setup()
    const deck = repo.createDeck('Biology')
    const used = media.add(png('used'), new Date(NOW.getTime() - 48 * HOUR))
    const old = media.add(png('old'), new Date(NOW.getTime() - 25 * HOUR))
    const recent = media.add(png('recent'), new Date(NOW.getTime() - HOUR))
    repo.createCard(deck.id, `What is shown? ${mediaRef(used, 'a cell')}`, 'A cell.')
    const result = media.sweep(NOW)
    expect(result.rows).toEqual([old])
    expect(files()).toEqual([used, recent].sort())
    expect(rowCount()).toBe(2)
    expect(repo.getMedia(old)).toBeUndefined()
    expect(existsSync(join(dir, old))).toBe(false)
  })

  it('keeps images referenced by answers and exam snapshots, even in options that do not parse; ignores references inside code', () => {
    const { media, repo, files } = setup()
    const deck = repo.createDeck('Biology')
    const long = new Date(NOW.getTime() - 30 * 24 * HOUR)
    const [inAnswer, inExam, inCode, inBroken] = ['a', 'e', 'c', 'b'].map((t) => media.add(png(t), long))
    repo.createCard(deck.id, 'Q', `See ${mediaRef(inAnswer, 'x')}`)
    repo.createCard(deck.id, `Code: \`${mediaRef(inCode, 'x')}\``, 'A')
    const ts = NOW.toISOString()
    repo.db.prepare("INSERT INTO exam_sessions (id, decks_json, size, started_at) VALUES ('x1', '[]', 2, ?)").run(ts)
    repo.db
      .prepare("INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key) VALUES ('x1', 0, 'gone', 'free', ?, 'k')")
      .run(`Q ${mediaRef(inExam)}`)
    repo.db
      .prepare("INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, mcq_json) VALUES ('x1', 1, 'gone', 'mcq', 'Q', 'k', ?)")
      .run(`{broken ${mediaRef(inBroken)}`)
    expect(media.sweep(NOW).rows).toEqual([inCode])
    expect(files()).toEqual([inAnswer, inExam, inBroken].sort())
  })

  it('keeps images in multiple-choice options (distractors too) and in exam option snapshots', () => {
    const { media, repo, files } = setup()
    const deck = repo.createDeck('Biology')
    const long = new Date(NOW.getTime() - 30 * 24 * HOUR)
    const [inDistractor, inExamOption, unused] = ['d', 'x', 'u'].map((t) => media.add(png(t), long))
    repo.createMcqCard(deck.id, 'Which is a cell?', { options: ['A nucleus', `This one ${mediaRef(inDistractor, 'cell')}`], correct: 0 })
    const ts = NOW.toISOString()
    repo.db.prepare("INSERT INTO exam_sessions (id, decks_json, size, started_at) VALUES ('x2', '[]', 1, ?)").run(ts)
    repo.db
      .prepare("INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, mcq_json) VALUES ('x2', 0, 'gone', 'mcq', 'Q', 'k', ?)")
      .run(JSON.stringify({ options: ['a', mediaRef(inExamOption)], correct: 0 }))
    expect(media.sweep(NOW).rows).toEqual([unused])
    expect(files()).toEqual([inDistractor, inExamOption].sort())
  })

  it('rewrites a stored file whose bytes no longer match its hash', () => {
    const { media, dir } = setup()
    const bytes = png('again')
    const hash = media.add(bytes)
    const damaged = Buffer.from(bytes)
    damaged[damaged.length - 1] ^= 0xff
    writeFileSync(join(dir, hash), damaged)
    expect(media.add(bytes)).toBe(hash)
    expect(Buffer.compare(readFileSync(join(dir, hash)), Buffer.from(bytes))).toBe(0)
  })

  it('never serves a symlink in the media folder', () => {
    const { media, dir, root } = setup()
    const hash = media.add(png('linked'))
    const outside = join(root, 'outside.png')
    writeFileSync(outside, png('linked'))
    rmSync(join(dir, hash))
    symlinkSync(outside, join(dir, hash))
    expect(media.path(hash)).toBeNull()
  })

  it('skips the sweep, deleting nothing, when the stored images cannot be listed', () => {
    const { media, repo, files, logs } = setup()
    const old = media.add(png('kept'), new Date(NOW.getTime() - 30 * 24 * HOUR))
    repo.listMedia = () => {
      throw new Error('database is locked')
    }
    expect(media.sweep(NOW)).toEqual({ rows: [], strayFiles: [], tempFiles: [] })
    expect(files()).toEqual([old])
    expect(logs.some((l) => l.includes('could not list images'))).toBe(true)
  })

  it('keeps an image referenced deeper than the scan nests', () => {
    const { media, repo, files } = setup()
    const deck = repo.createDeck('Biology')
    const deep = media.add(png('deep'), new Date(NOW.getTime() - 30 * 24 * HOUR))
    const card = repo.createCard(deck.id, 'Q', 'A')
    repo.db.prepare('UPDATE cards SET options_json = ? WHERE id = ?').run(JSON.stringify({ a: { b: { c: { d: { e: mediaRef(deep) } } } } }), card.id)
    expect(media.sweep(NOW).rows).toEqual([])
    expect(files()).toEqual([deep])
  })

  it('removes old stray hash files and old temporary files, and leaves every other file alone', () => {
    const { media, dir, files } = setup()
    mkdirSync(dir, { recursive: true })
    const strayOld = sha(png('stray-old'))
    const strayNew = sha(png('stray-new'))
    for (const n of [strayOld, strayNew, '.tmp-abc-old', '.tmp-abc-new', 'keep.txt']) writeFileSync(join(dir, n), 'x')
    age(join(dir, strayOld), 25 * HOUR)
    age(join(dir, strayNew), HOUR)
    age(join(dir, '.tmp-abc-old'), 2 * HOUR)
    age(join(dir, '.tmp-abc-new'), 60_000)
    age(join(dir, 'keep.txt'), 1000 * HOUR)
    const result = media.sweep(NOW)
    expect(result).toEqual({ rows: [], strayFiles: [strayOld], tempFiles: ['.tmp-abc-old'] })
    expect(files()).toEqual(['.tmp-abc-new', strayNew, 'keep.txt'].sort())
  })

  it('removes an old unreferenced row whose file is already gone, and never throws without a folder', () => {
    const { media, dir, rowCount } = setup()
    const hash = media.add(png(), new Date(NOW.getTime() - 25 * HOUR))
    rmSync(dir, { recursive: true })
    expect(media.sweep(NOW).rows).toEqual([hash])
    expect(rowCount()).toBe(0)
  })
})
