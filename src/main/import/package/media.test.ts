import { describe, expect, it } from 'vitest'
import { MEDIA_MAX_BYTES } from '@shared/media'
import { PACKAGE_FIELD_MAX_CHARS, inspectPackageMedia } from './media'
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
})
