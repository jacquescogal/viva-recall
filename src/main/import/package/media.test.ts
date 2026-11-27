import { describe, expect, it } from 'vitest'
import { MEDIA_MAX_BYTES } from '@shared/media'
import { MEDIA_BUDGET_MAX_MS, PACKAGE_FIELD_MAX_CHARS, inspectPackageMedia, mediaBudgetMs, readPlannedImage } from './media'
import { PNG, SVG, contents, mediaFile, sha } from './fixtures.test-helpers'
import { damaged, packageUnreadable } from './types'

const note = (id: number, ...fields: string[]) => ({ id, guid: `g${id}`, noteTypeId: 1, fields, tags: [] })

describe('inspectPackageMedia', () => {
  it('hashes referenced images once each and classifies the ones it skips', async () => {
    const a = mediaFile('0', 'a.png', PNG)
    const big = mediaFile('1', 'big.png', PNG, { size: MEDIA_MAX_BYTES + 1 })
    const svg = mediaFile('2', 'v.svg', SVG)
    const broken = mediaFile('3', 'broken.png', PNG, { fail: damaged('a media entry is damaged') })
    const unused = mediaFile('4', 'unused.png', PNG)
    const spaced = mediaFile('5', 'a b.png', PNG)
    const c = contents({
      media: [a, big, svg, broken, unused, spaced],
      notes: [
        note(1, '<img src="a.png"> <img src="big.png">', '<img src="v.svg"><img src="gone.png">'),
        note(2, '<img src="a.png"><img src="broken.png"><img src="a%20b.png">', '')
      ]
    })
    const images = await inspectPackageMedia(c)
    expect(images.get('a.png')).toEqual({ ok: true, name: 'a.png', index: '0', bytes: PNG.byteLength, hash: sha(PNG), mime: 'image/png' })
    expect(images.get('a%20b.png')).toMatchObject({ ok: true, name: 'a b.png', index: '5' })
    expect(images.get('big.png')).toEqual({ ok: false, reason: 'tooLarge' })
    expect(images.get('v.svg')).toEqual({ ok: false, reason: 'unsupported' })
    expect(images.get('broken.png')).toEqual({ ok: false, reason: 'damaged' })
    expect(images.get('gone.png')).toEqual({ ok: false, reason: 'missing' })
    expect(a.reads).toBe(1)
    expect(big.reads).toBe(0)
    expect(unused.reads).toBe(0)
  })

  it('refuses bytes over the limit even when the declared size is small', async () => {
    const liar = mediaFile('0', 'x.png', new Uint8Array(MEDIA_MAX_BYTES + 1).fill(0x89), { size: 10 })
    const images = await inspectPackageMedia(contents({ media: [liar], notes: [note(1, '<img src="x.png">', '')] }))
    expect(images.get('x.png')).toEqual({ ok: false, reason: 'tooLarge' })
  })

  it('passes on a package that can no longer be read, and stops when cancelled', async () => {
    const gone = mediaFile('0', 'a.png', PNG, { fail: packageUnreadable(new Error('ENOENT')) })
    await expect(inspectPackageMedia(contents({ media: [gone], notes: [note(1, '<img src="a.png">', '')] }))).rejects.toMatchObject({ code: 'io' })
    const ac = new AbortController()
    ac.abort()
    const c = contents({ media: [mediaFile('0', 'a.png', PNG)], notes: [note(1, '<img src="a.png">', '')] })
    await expect(inspectPackageMedia(c, { signal: ac.signal })).rejects.toMatchObject({ code: 'cancelled' })
    // Aborted while the last image is being read: still cancelled.
    const late = new AbortController()
    const last = { ...mediaFile('0', 'a.png', PNG), read: async () => (late.abort(), PNG) }
    await expect(inspectPackageMedia(contents({ media: [last], notes: [note(1, '<img src="a.png">', '')] }), { signal: late.signal })).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('does not read images referenced only from fields over the size cap', async () => {
    const a = mediaFile('0', 'a.png', PNG)
    const big = '<img src="a.png">' + 'x'.repeat(PACKAGE_FIELD_MAX_CHARS)
    const images = await inspectPackageMedia(contents({ media: [a], notes: [note(1, big, 'unmapped <img src="b.png">')] }))
    expect([...images.keys()]).toEqual(['b.png'])
    expect(a.reads).toBe(0)
  })

  it('does not read images only cloze notes reference', async () => {
    const a = mediaFile('0', 'a.png', PNG)
    const images = await inspectPackageMedia(contents({ media: [a], notes: [{ ...note(1, '<img src="a.png">', ''), noteTypeId: 2 }] }))
    expect(images.size).toBe(0)
    expect(a.reads).toBe(0)
  })

  it('passes its signal to each media read', async () => {
    const seen: (AbortSignal | undefined)[] = []
    const m = { ...mediaFile('0', 'a.png', PNG), read: async (o?: { signal?: AbortSignal }) => (seen.push(o?.signal), PNG) }
    await inspectPackageMedia(contents({ media: [m], notes: [note(1, '<img src="a.png">', '')] }))
    expect(seen).toHaveLength(1)
    expect(seen[0]).toBeInstanceOf(AbortSignal)
  })

  it('refuses reads that together outlast the media budget, aborting the read in progress', async () => {
    let readSignal: AbortSignal | undefined
    const slow = {
      ...mediaFile('0', 'a.png', PNG),
      read: (o?: { signal?: AbortSignal }) => {
        readSignal = o?.signal
        return new Promise<Uint8Array>(() => undefined)
      }
    }
    const started = Date.now()
    const err = await inspectPackageMedia(contents({ media: [slow], notes: [note(1, '<img src="a.png">', '')] }), { budgetMs: 50 }).catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'unsupported', message: expect.stringMatching(/images take too long to read/) })
    expect(Date.now() - started).toBeLessThan(2000)
    expect(readSignal?.aborted).toBe(true)
  })

  it('cancels a read in progress when its signal aborts', async () => {
    const ac = new AbortController()
    const slow = { ...mediaFile('0', 'a.png', PNG), read: () => (setTimeout(() => ac.abort(), 10), new Promise<Uint8Array>(() => undefined)) }
    await expect(inspectPackageMedia(contents({ media: [slow], notes: [note(1, '<img src="a.png">', '')] }), { signal: ac.signal })).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('grows the default budget with the listed media size, within its maximum', () => {
    expect(mediaBudgetMs(0)).toBe(30_000)
    expect(mediaBudgetMs(80 * 1024 * 1024)).toBe(40_000)
    expect(mediaBudgetMs(1e12)).toBe(MEDIA_BUDGET_MAX_MS)
  })
})

describe('readPlannedImage', () => {
  const planned = { name: 'a.png', index: '0', bytes: PNG.byteLength, hash: sha(PNG), mime: 'image/png' as const }

  it('reads a planned image again when it still matches', async () => {
    const a = mediaFile('0', 'a.png', PNG)
    expect(await readPlannedImage(contents({ media: [a] }), planned)).toEqual(PNG)
  })

  it('refuses without reading an image listed over 5 MB or at another size, and one whose bytes changed', async () => {
    const big = mediaFile('0', 'a.png', PNG, { size: MEDIA_MAX_BYTES + 1 })
    await expect(readPlannedImage(contents({ media: [big] }), planned)).rejects.toMatchObject({ code: 'damaged' })
    expect(big.reads).toBe(0)
    const resized = mediaFile('0', 'a.png', PNG, { size: PNG.byteLength + 1 })
    await expect(readPlannedImage(contents({ media: [resized] }), planned)).rejects.toMatchObject({ code: 'damaged' })
    expect(resized.reads).toBe(0)
    const changed = PNG.slice()
    changed[changed.length - 1] ^= 1
    await expect(readPlannedImage(contents({ media: [mediaFile('0', 'a.png', changed)] }), planned)).rejects.toMatchObject({
      code: 'damaged',
      message: expect.stringMatching(/no longer matches/)
    })
    await expect(readPlannedImage(contents({ media: [] }), planned)).rejects.toMatchObject({ code: 'damaged' })
  })
})
