/**
 * Test-only encoders for building newer-format deck package fixtures in code: a small Zstandard frame writer and a
 * protobuf writer. Not used by the app.
 *
 * The Zstandard writer emits valid frames from raw blocks, RLE blocks, or compressed blocks whose literals are stored
 * raw with no sequences. That exercises the decoder's frame, block and literals paths without needing a real
 * compressor (Electron's Node has no zstd); Huffman/FSE decoding is the decoder library's own tested code.
 */

const MAX_BLOCK = 128 * 1024

export interface FrameOptions {
  /** How to store the data: `raw` blocks, `literals` (compressed blocks of raw literals), or `rle` (data must be one repeated byte). */
  blocks?: 'raw' | 'literals' | 'rle'
  /** Declare the content size in the header (8-byte field). */
  contentSize?: number | boolean
  /** Set the content checksum flag (4 zero bytes follow the last block; the decoder doesn't check them). */
  checksum?: boolean
  /** Window log for the window descriptor (default 17, 128 KB). */
  windowLog?: number
  /** Dictionary id to declare (1-byte field); 0 means none. */
  dictId?: number
}

const le = (n: number, bytes: number): number[] => Array.from({ length: bytes }, (_, k) => Math.floor(n / 2 ** (8 * k)) % 256)

function blockHeader(last: boolean, type: number, size: number): number[] {
  return le(size * 8 + type * 2 + (last ? 1 : 0), 3)
}

/** One Zstandard frame holding `data`. */
export function zstdFrame(data: Uint8Array, options: FrameOptions = {}): Uint8Array {
  const { blocks = 'raw', checksum = false, windowLog = 17, dictId = 0 } = options
  const declared = options.contentSize === true ? data.length : options.contentSize === false ? undefined : options.contentSize
  const out: number[] = [0x28, 0xb5, 0x2f, 0xfd]
  const fcsFlag = declared === undefined ? 0 : 3
  out.push((fcsFlag << 6) | ((checksum ? 1 : 0) << 2) | (dictId ? 1 : 0))
  out.push((windowLog - 10) << 3)
  if (dictId) out.push(dictId)
  if (declared !== undefined) out.push(...le(declared, 8))
  const parts: Uint8Array[] = [Uint8Array.from(out)]
  const step = blocks === 'literals' ? MAX_BLOCK - 4 : MAX_BLOCK
  let at = 0
  do {
    const chunk = data.subarray(at, at + step)
    at += chunk.length
    const last = at >= data.length
    if (blocks === 'rle') {
      parts.push(Uint8Array.from([...blockHeader(last, 1, chunk.length), chunk[0] ?? 0]))
    } else if (blocks === 'literals') {
      const n = chunk.length
      const lit = [((n & 0xf) << 4) | (3 << 2), (n >> 4) & 0xff, (n >> 12) & 0xff]
      parts.push(Uint8Array.from(blockHeader(last, 2, 3 + n + 1)), Uint8Array.from(lit), chunk, Uint8Array.from([0]))
    } else {
      parts.push(Uint8Array.from(blockHeader(last, 0, chunk.length)), chunk)
    }
  } while (at < data.length)
  if (checksum) parts.push(new Uint8Array(4))
  return concat(parts)
}

/** A frame of `size` copies of `byte` in RLE blocks: a few bytes per 128 KB of output. */
export const rleFrame = (byte: number, size: number, options: Omit<FrameOptions, 'blocks'> = {}): Uint8Array => {
  const out: Uint8Array[] = []
  const header = zstdFrame(new Uint8Array(0), { ...options, blocks: 'raw' })
  // Reuse the header (everything before the empty raw block, which is 3 bytes, and any checksum).
  out.push(header.subarray(0, header.length - 3 - (options.checksum ? 4 : 0)))
  let left = size
  do {
    const n = Math.min(MAX_BLOCK, left)
    left -= n
    out.push(Uint8Array.from([...blockHeader(left === 0, 1, n), byte]))
  } while (left > 0)
  if (options.checksum) out.push(new Uint8Array(4))
  return concat(out)
}

/** A skippable frame of `size` bytes. */
export const skippableFrame = (size: number): Uint8Array => Uint8Array.from([0x50, 0x2a, 0x4d, 0x18, ...le(size, 4), ...new Array<number>(size).fill(7)])

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

// Protobuf

export function pbVarint(n: number): number[] {
  const out: number[] = []
  let v = n
  while (v >= 128) {
    out.push((v % 128) | 0x80)
    v = Math.floor(v / 128)
  }
  out.push(v)
  return out
}

/** A varint field. */
export const pbInt = (field: number, value: number): Uint8Array => Uint8Array.from([...pbVarint(field * 8), ...pbVarint(value)])

/** A length-delimited field (bytes, string or nested message). */
export function pbBytes(field: number, value: Uint8Array | string): Uint8Array {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  return concat([Uint8Array.from([...pbVarint(field * 8 + 2), ...pbVarint(bytes.length)]), bytes])
}

/** A message from its fields. */
export const pbMessage = (...parts: Uint8Array[]): Uint8Array => concat(parts)

/**
 * A frame of `blocks` compressed blocks, each the 9-byte body `00 ff ff ff 54 00 00 34 01`: no literals, 98,303
 * sequences with RLE tables and match-length code 52, which make the decoder copy for billions of iterations with no
 * input bits behind them, while producing almost nothing.
 */
export function sequenceBomb(blocks = 1, windowDescriptor = 0): Uint8Array {
  const body = [0x00, 0xff, 0xff, 0xff, 0x54, 0x00, 0x00, 0x34, 0x01]
  const parts = [0x28, 0xb5, 0x2f, 0xfd, 0x00, windowDescriptor]
  for (let i = 0; i < blocks; i++) parts.push(...blockHeader(i === blocks - 1, 2, body.length), ...body)
  return Uint8Array.from(parts)
}
