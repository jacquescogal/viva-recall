import { describe, expect, it } from 'vitest'
import { fields, ProtobufError, readMessage, readVarint } from './protobuf'
import { concat, pbBytes, pbInt, pbMessage, pbVarint, rleFrame, skippableFrame, zstdFrame } from './testing/encode'
import { PackageError } from './types'
import { BoundedZstd, MAX_ZSTD_WINDOW, WORK_ALLOWANCE, WORK_PER_BYTE } from './zstd'
import { decompressBounded } from './testing/zstd'

const tooLarge = (): PackageError => new PackageError('too_large', 'This deck package (.apkg) is too large to import.')
const opts = (maxOutput = 64 * 1024 * 1024) => ({ maxOutput, tooLarge, what: 'its test data can’t be unpacked' })

const sample = (n: number): Uint8Array => Uint8Array.from({ length: n }, (_, i) => (i * 31 + (i >> 8)) & 0xff)

async function refusal(promise: Promise<unknown>): Promise<PackageError> {
  const e = await promise.then(
    () => null,
    (err: unknown) => err
  )
  expect(e).toBeInstanceOf(PackageError)
  return e as PackageError
}

describe('bounded zstd', () => {
  for (const blocks of ['raw', 'literals'] as const) {
    it(`decompresses ${blocks} blocks across several blocks`, async () => {
      const data = sample(300_000)
      expect(Array.from(await decompressBounded(zstdFrame(data, { blocks }), opts()))).toEqual(Array.from(data))
    })
  }

  it('decompresses RLE blocks, several frames, skippable frames and checksummed frames', async () => {
    const a = sample(1000)
    const input = concat([zstdFrame(a, { checksum: true, contentSize: true }), skippableFrame(10), rleFrame(9, 200_000)])
    const out = await decompressBounded(input, opts())
    expect(out.length).toBe(201_000)
    expect(Array.from(out.subarray(0, 1000))).toEqual(Array.from(a))
    expect(out.subarray(1000).every((b) => b === 9)).toBe(true)
  })

  it('decompresses an input fed one byte at a time', async () => {
    const data = sample(5000)
    const input = concat([zstdFrame(data.subarray(0, 2000), { blocks: 'literals' }), zstdFrame(data.subarray(2000), { checksum: true })])
    const chunks: Uint8Array[] = []
    const z = new BoundedZstd(opts(), (c) => {
      chunks.push(c)
    })
    for (let i = 0; i < input.length; i++) await z.push(input.subarray(i, i + 1))
    await z.end()
    expect(Array.from(concat(chunks))).toEqual(Array.from(data))
  })

  it('decompresses an empty frame', async () => {
    expect((await decompressBounded(zstdFrame(new Uint8Array(0)), opts())).length).toBe(0)
  })

  it('stops a stream that produces more than its cap, without passing on more than the cap', async () => {
    let passed = 0
    const z = new BoundedZstd(opts(1024 * 1024), (c) => {
      passed += c.length
    })
    const err = await refusal(
      (async () => {
        await z.push(rleFrame(0, 1024 * 1024 * 1024))
        await z.end()
      })()
    )
    expect(err.code).toBe('too_large')
    expect(passed).toBeLessThanOrEqual(1024 * 1024)
  })

  it('refuses a declared content size over the cap before decoding', async () => {
    let passed = 0
    const z = new BoundedZstd(opts(1000), (c) => {
      passed += c.length
    })
    const err = await refusal(z.push(zstdFrame(sample(10), { contentSize: 2 ** 40 })))
    expect(err.code).toBe('too_large')
    expect(passed).toBe(0)
  })

  it('refuses a window larger than the cap', async () => {
    const err = await refusal(decompressBounded(zstdFrame(sample(10), { windowLog: 31 }), opts()))
    expect(err.code).toBe('unsupported')
    expect(err.message).toMatch(/too much memory/)
    expect(MAX_ZSTD_WINDOW).toBe(8 * 1024 * 1024)
  })

  it('refuses a single-segment frame whose window (its content size) is over the cap', async () => {
    // Single segment, 4-byte content size of 1 GB, no window descriptor.
    const header = Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, (2 << 6) | (1 << 5), 0, 0, 0, 0x40])
    const err = await refusal(decompressBounded(concat([header, Uint8Array.from([1, 0, 0])]), opts(2 ** 31)))
    expect(err.code).toBe('unsupported')
  })

  describe('work budget', () => {
    /** A frame header (no content size) with this window log, then `count` raw blocks of one byte each. */
    const tinyBlocks = (windowLog: number, count: number): Uint8Array => {
      const out = new Uint8Array(6 + count * 4)
      out.set([0x28, 0xb5, 0x2f, 0xfd, 0, (windowLog - 10) << 3])
      for (let k = 0; k < count; k++) out.set([(1 << 3) | (k === count - 1 ? 1 : 0), 0, 0, 0x41], 6 + 4 * k)
      return out
    }
    /** `count` frames, each with this window log and one raw block of one byte. */
    const tinyFrames = (windowLog: number, count: number): Uint8Array =>
      concat(Array.from({ length: count }, () => Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0, (windowLog - 10) << 3, (1 << 3) | 1, 0, 0, 0x41])))

    const GB = 1024 * 1024 * 1024
    /**
     * Time allowed for one refused decode, timed around the decode only (inputs are built first). Measured alone,
     * these decodes take about 0-180 ms, and up to about 0.5 s with four full suites at once (once 2.5 s, with
     * test bundles being rebuilt alongside); without the budget they would allocate one 8 MB window per frame or block
     * (about 1 ms each, see WORK_ALLOWANCE), i.e. 100 s or more for 100,000 frames. 10 s stays far below that.
     */
    const DECODE_BUDGET_MS = 10_000

    it('refuses at once a 128 MB-window frame of many tiny blocks', async () => {
      const input = tinyBlocks(27, 250_000)
      const started = Date.now()
      const err = await refusal(decompressBounded(input, opts(GB)))
      expect(err.code).toBe('unsupported')
      expect(Date.now() - started).toBeLessThan(DECODE_BUDGET_MS)
    })

    it('refuses quickly a frame at the largest window made of many tiny blocks', async () => {
      const input = tinyBlocks(23, 250_000)
      const started = Date.now()
      const err = await refusal(decompressBounded(input, opts(GB)))
      expect(err.code).toBe('unsupported')
      expect(err.message).toMatch(/takes too long to unpack/)
      expect(Date.now() - started).toBeLessThan(DECODE_BUDGET_MS)
    })

    it('refuses quickly many tiny frames each asking for a large window', async () => {
      for (const log of [23, 27]) {
        const input = tinyFrames(log, 100_000)
        const started = Date.now()
        const err = await refusal(decompressBounded(input, opts(GB)))
        expect(err.code).toBe('unsupported')
        // Measured alone: about 105-145 ms at window log 23, under 2 ms at 27 (refused at its first frame).
        expect(Date.now() - started).toBeLessThan(DECODE_BUDGET_MS)
      }
    })

    it('caps a frame’s window at the output cap, so a small output can’t ask for a large window', async () => {
      // 12 bytes declared with a 128 MB window: decoded with a 1 KB window, quickly.
      const data = sample(12)
      const frame = zstdFrame(data, { windowLog: 27 })
      const blocks = tinyBlocks(27, 250_000)
      const started = Date.now()
      expect(Array.from(await decompressBounded(frame, opts(12)))).toEqual(Array.from(data))
      // And many tiny blocks in such a frame cost next to nothing before the cap stops them.
      const err = await refusal(decompressBounded(blocks, opts(12)))
      expect(err.code).toBe('too_large')
      expect(Date.now() - started).toBeLessThan(DECODE_BUDGET_MS)
    })

    it('still reads a large stream at the largest window, which costs the most work per byte', async () => {
      const out = await decompressBounded(rleFrame(5, 64 * 1024 * 1024, { windowLog: 23 }), opts(GB))
      expect(out.length).toBe(64 * 1024 * 1024)
      expect(WORK_PER_BYTE).toBe(128)
      expect(WORK_ALLOWANCE).toBe(32 * MAX_ZSTD_WINDOW)
    })

    it('yields to the event loop and checks for cancellation during a long decompression', async () => {
      let checks = 0
      let ticks = 0
      const timer = setInterval(() => ticks++, 1)
      const err = await refusal(
        decompressBounded(rleFrame(5, 256 * 1024 * 1024, { windowLog: 23 }), {
          ...opts(GB),
          checkAborted: () => {
            if (++checks === 3) throw new PackageError('cancelled', 'Reading this deck package (.apkg) was cancelled.')
          }
        })
      )
      clearInterval(timer)
      expect(err.code).toBe('cancelled')
      expect(ticks).toBeGreaterThan(0)
    })
  })

  const damagedCases: [string, Uint8Array][] = [
    ['data that is not zstd', new TextEncoder().encode('just text, not a zstd stream')],
    ['an empty input', new Uint8Array(0)],
    ['a stream cut short', zstdFrame(sample(5000)).subarray(0, 3000)],
    ['a stream cut inside its header', zstdFrame(sample(10)).subarray(0, 5)],
    ['a dictionary id', zstdFrame(sample(10), { dictId: 7 })],
    ['a reserved block type', Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0, 7 << 3, ...[1 | (3 << 1), 0, 0]])],
    ['a block over the block maximum', Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0, 7 << 3, ...[1, 0, 0x20], ...new Array<number>(10).fill(0)])],
    ['trailing garbage after a frame', concat([zstdFrame(sample(10)), Uint8Array.from([1, 2, 3, 4, 5])])],
    [
      'a corrupt compressed block',
      // A compressed block whose literals claim Huffman coding with a nonsense table.
      Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0, 7 << 3, ...[(12 << 3) | (2 << 1) | 1, 0, 0], 0x22, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])
    ]
  ]
  for (const [what, input] of damagedCases) {
    it(`refuses ${what} as damaged`, async () => {
      const err = await refusal(decompressBounded(input, opts()))
      expect(err.code).toBe('damaged')
      expect(err.message).toBe('This deck package (.apkg) is damaged: its test data can’t be unpacked.')
    })
  }
})

describe('protobuf reader', () => {
  it('reads varints, strings, nested messages and skips fixed-width fields', () => {
    const fixed = Uint8Array.from([...pbVarint(4 * 8 + 5), 1, 2, 3, 4, ...pbVarint(5 * 8 + 1), 1, 2, 3, 4, 5, 6, 7, 8])
    const msg = pbMessage(pbInt(1, 300), pbBytes(2, 'héllo'), fixed, pbBytes(3, pbMessage(pbInt(1, 2 ** 40))), pbInt(255, 7))
    const f = readMessage(msg)
    expect(f.map((x) => x.field)).toEqual([1, 2, 4, 5, 3, 255])
    expect(f[0].value).toBe(300)
    expect(new TextDecoder().decode(f[1].value as Uint8Array)).toBe('héllo')
    expect(readMessage(f[4].value as Uint8Array)[0].value).toBe(2 ** 40)
    expect(f[5].value).toBe(7)
  })

  const bad: [string, number[]][] = [
    ['a truncated varint', [0x08, 0x80]],
    ['a varint of more than ten bytes', [0x08, ...new Array<number>(11).fill(0x80)]],
    ['a varint beyond 2^53', [0x08, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f]],
    ['a length past the end', [0x12, 0x05, 1, 2]],
    ['a truncated fixed field', [0x0d, 1, 2]],
    ['a group', [0x0b]],
    ['field number 0', [0x00, 0x01]]
  ]
  for (const [what, bytes] of bad) {
    it(`refuses ${what}`, () => {
      expect(() => readMessage(Uint8Array.from(bytes))).toThrow(ProtobufError)
    })
  }

  it('reads fields lazily', () => {
    const it = fields(Uint8Array.from([0x08, 0x01, 0x12, 0x09]))
    expect(it.next().value).toEqual({ field: 1, wire: 0, value: 1 })
    expect(() => it.next()).toThrow(ProtobufError)
    expect(readVarint(Uint8Array.from([0xac, 0x02]), 0)).toEqual([300, 2])
  })
})
