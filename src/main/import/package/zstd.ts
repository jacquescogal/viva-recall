import { Decompress } from 'fzstd'
import { damaged, PackageError } from './types'

/**
 * Bounded Zstandard decompression for untrusted deck packages, on top of fzstd's streaming decoder.
 *
 * fzstd trusts each frame header: it allocates a window of the declared size (for a single-segment frame, the
 * declared content size, up to about 2 GB) before decoding anything, and after every block it shifts the whole
 * window (`copyWithin` over the window's length), so each block costs time in proportion to the window, however
 * little it outputs. So every input chunk first goes through a small scanner that walks frame headers, block headers
 * and skippable frames without decoding, and:
 *
 * - refuses a malformed stream before fzstd sees it;
 * - caps the window of every frame that isn't single-segment (whether or not it declares a content size) at the
 *   stream's output cap, by rewriting the frame's window descriptor (no back reference in a stream that stays within
 *   its cap can reach further back than the cap), and refuses a frame whose window is still over `MAX_ZSTD_WINDOW`;
 * - charges every frame and block the work fzstd will do for it (the window it allocates or shifts, plus the block),
 *   and refuses the stream once that work passes `WORK_PER_BYTE` times the output produced plus `WORK_ALLOWANCE`, so
 *   total work is bounded in proportion to the output (itself capped) whatever the input looks like;
 * - hands fzstd the input in slices of at most about `SLICE_WORK` of work, yielding to the event loop (a macrotask)
 *   and calling `checkAborted` between slices.
 *
 * None of this can see work fzstd does inside one block's sequences (a block can claim huge match lengths with no
 * input behind them), so the app never runs this on its main thread: every decode runs in a worker thread with a
 * wall-clock limit (zstdWorker.ts, zstdDecoder.ts). The accounting here keeps that thread's memory and output bounded
 * and refuses the floods it can see early.
 *
 * Output is counted as fzstd produces it (one block, at most 128 KB, at a time) and the stream is stopped the moment
 * it passes its cap.
 */

/**
 * Largest decompression window accepted (2^23 bytes, 8 MB): what compression levels up to 19 use. Larger windows
 * (the "ultra" levels and long-distance mode) are refused: fzstd's per-block window shift makes them slow in
 * proportion to the window (measured: 64 MB of output in ~0.4 s at 8 MB, ~1.1 s at 32 MB, ~7.6 s at 128 MB).
 */
export const MAX_ZSTD_WINDOW = 8 * 1024 * 1024
/** A block never regenerates or holds more than this. */
const MAX_BLOCK = 128 * 1024
/** Smallest window a window descriptor can express. */
const MIN_WINDOW = 1024
/**
 * Work allowed per byte of output. A real stream's full 128 KB blocks cost at most `MAX_ZSTD_WINDOW` / 128 KB = 64
 * per byte; twice that leaves room for its partial blocks.
 */
export const WORK_PER_BYTE = 2 * (MAX_ZSTD_WINDOW / MAX_BLOCK)
/** Work allowed on top, whatever the output: frame allocations and short last blocks (about 30 ms of work). */
export const WORK_ALLOWANCE = 32 * MAX_ZSTD_WINDOW
/** Work handed to fzstd between yields to the event loop (a few milliseconds). */
const SLICE_WORK = 8 * MAX_ZSTD_WINDOW
/** Least work charged per block, for the entropy tables a tiny compressed block can make fzstd build. */
const MIN_BLOCK_WORK = 64 * 1024

const ZSTD_MAGIC = 0xfd2fb528
const isSkippableMagic = (m: number): boolean => m >>> 4 === 0x184d2a5

export interface BoundedZstdOptions {
  /** Most bytes the whole stream may produce. */
  maxOutput: number
  /** The error thrown when the stream produces (or declares) more than `maxOutput`. */
  tooLarge: () => PackageError
  /** Completes "This deck package (.apkg) is damaged: …" for a malformed stream, e.g. "its media list can’t be unpacked". */
  what: string
  /** Called between slices of work; throws (for example a `cancelled` error) to stop the decompression. */
  checkAborted?: () => void
}

type State =
  | { kind: 'magic' }
  | { kind: 'frameHeader'; need: number }
  | { kind: 'skippableSize' }
  | { kind: 'skip'; left: number; then: 'magic' | 'blockHeader'; toDecoder: boolean }
  | { kind: 'blockHeader' }

const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/** Streams a Zstandard input to `sink`, bounded as described above. Push input with `push`, then call `end`. */
export class BoundedZstd {
  private readonly decoder: Decompress
  private produced = 0
  private pending: Uint8Array[] = []
  private state: State = { kind: 'magic' }
  /** Header bytes collected so far for the current magic / frame header / block header / skippable size. */
  private header: number[] = []
  /** Bytes scanned but not yet handed to fzstd (the current slice). */
  private slice: Uint8Array[] = []
  private sliceWork = 0
  private work = 0
  private frames = 0
  private window = MIN_WINDOW
  /** Largest block the frame's declared window allows; a larger one is malformed. */
  private blockMax = MAX_BLOCK
  /** Largest block the capped window allows; a larger (but well-formed) one would pass the output cap. */
  private cappedBlockMax = MAX_BLOCK
  private checksum = false
  private ended = false

  constructor(
    private readonly options: BoundedZstdOptions,
    private readonly sink: (chunk: Uint8Array) => void | Promise<void>
  ) {
    this.decoder = new Decompress((data) => {
      if (!data.length) return
      this.produced += data.length
      if (this.produced > this.options.maxOutput) throw this.options.tooLarge()
      this.pending.push(data)
    })
  }

  /** Total bytes produced so far. */
  get size(): number {
    return this.produced
  }

  /** Decompresses one chunk of input, passing its output to the sink in order. */
  async push(chunk: Uint8Array): Promise<void> {
    if (this.ended) throw new Error('BoundedZstd: push after end')
    let i = 0
    while (i < chunk.length) {
      i = this.scan(chunk, i)
      if (this.sliceWork >= SLICE_WORK) await this.flush(false)
    }
    await this.flush(false)
  }

  /** Ends the input; throws if it stopped anywhere but between frames, or held no frame. */
  async end(): Promise<void> {
    if (this.ended) return
    this.ended = true
    if (this.state.kind !== 'magic' || this.header.length !== 0 || this.frames === 0) throw this.damaged()
    await this.flush(true)
  }

  private damaged(cause?: unknown): PackageError {
    return damaged(this.options.what, cause)
  }

  private charge(work: number): void {
    this.work += work
    this.sliceWork += work
  }

  /** Hands the current slice to fzstd, checks the work budget, passes the output on, then yields if it was big. */
  private async flush(final: boolean): Promise<void> {
    const parts = this.slice
    const big = this.sliceWork >= SLICE_WORK
    this.slice = []
    this.sliceWork = 0
    if (parts.length || final) {
      const input = parts.length === 1 ? parts[0] : concat(parts)
      try {
        this.decoder.push(input, final)
      } catch (e) {
        if (e instanceof PackageError) throw e
        throw this.damaged(e)
      }
    }
    if (this.work > WORK_PER_BYTE * this.produced + WORK_ALLOWANCE) {
      throw new PackageError('unsupported', 'This deck package (.apkg) is compressed in a way that takes too long to unpack.')
    }
    const out = this.pending
    this.pending = []
    for (const c of out) await this.sink(c)
    if (big) {
      await yieldToEventLoop()
      this.options.checkAborted?.()
    }
  }

  /**
   * Walks the structure of `chunk` from `start` (continuing from earlier chunks), adding what fzstd should see to the
   * current slice and charging its work; throws on anything refused. Returns where it stopped: the end of the chunk,
   * or earlier once the slice holds `SLICE_WORK` of work.
   */
  private scan(chunk: Uint8Array, start: number): number {
    let i = start
    while (i < chunk.length && this.sliceWork < SLICE_WORK) {
      const s = this.state
      if (s.kind === 'skip') {
        const n = Math.min(s.left, chunk.length - i)
        if (s.toDecoder) this.slice.push(chunk.subarray(i, i + n))
        i += n
        s.left -= n
        if (s.left === 0) this.state = s.then === 'magic' ? { kind: 'magic' } : { kind: 'blockHeader' }
        continue
      }
      this.header.push(chunk[i++])
      const h = this.header
      if (s.kind === 'magic') {
        if (h.length < 4) continue
        const magic = (h[0] | (h[1] << 8) | (h[2] << 16) | (h[3] << 24)) >>> 0
        this.header = []
        if (magic === ZSTD_MAGIC) {
          this.slice.push(Uint8Array.from(h))
          this.state = { kind: 'frameHeader', need: 1 }
        } else if (isSkippableMagic(magic)) {
          // Skippable frames are dropped here; fzstd never sees them.
          this.state = { kind: 'skippableSize' }
        } else throw this.damaged()
      } else if (s.kind === 'skippableSize') {
        if (h.length < 4) continue
        const size = (h[0] | (h[1] << 8) | (h[2] << 16) | (h[3] << 24)) >>> 0
        this.header = []
        this.state = size ? { kind: 'skip', left: size, then: 'magic', toDecoder: false } : { kind: 'magic' }
      } else if (s.kind === 'frameHeader') {
        if (h.length === 1) {
          const fhd = h[0]
          if (fhd & 0x08) throw this.damaged() // reserved bit
          const singleSegment = (fhd >> 5) & 1
          const dictBytes = [0, 1, 2, 4][fhd & 3]
          const fcsFlag = fhd >> 6
          const fcsBytes = fcsFlag === 0 ? singleSegment : 1 << fcsFlag
          s.need = 1 + (singleSegment ? 0 : 1) + dictBytes + fcsBytes
        }
        if (h.length < s.need) continue
        this.slice.push(this.frameHeader(h))
        this.header = []
        this.frames++
        // fzstd allocates (and zeroes) the window for each frame.
        this.charge(this.window + MIN_BLOCK_WORK)
        this.state = { kind: 'blockHeader' }
      } else {
        if (h.length < 3) continue
        const bh = h[0] | (h[1] << 8) | (h[2] << 16)
        this.header = []
        const last = bh & 1
        const type = (bh >> 1) & 3
        const size = bh >>> 3
        if (type === 3 || size > this.blockMax) throw this.damaged()
        if (size > this.cappedBlockMax) throw this.options.tooLarge()
        this.slice.push(Uint8Array.from(h))
        // fzstd shifts the whole window after every block, then copies the block in.
        this.charge(this.window + Math.max(size, MIN_BLOCK_WORK))
        // An RLE block's body is its one repeated byte; a raw or compressed block's is `size` bytes.
        const body = type === 1 ? 1 : size
        if (last) {
          // After the last block's body comes the optional 4-byte checksum, then the next frame's magic.
          const left = body + (this.checksum ? 4 : 0)
          this.state = left > 0 ? { kind: 'skip', left, then: 'magic', toDecoder: true } : { kind: 'magic' }
        } else {
          this.state = body > 0 ? { kind: 'skip', left: body, then: 'blockHeader', toDecoder: true } : { kind: 'blockHeader' }
        }
      }
    }
    return i
  }

  /** Checks a complete frame header and returns it as fzstd should see it, its window capped at the output cap. */
  private frameHeader(h: number[]): Uint8Array {
    const out = Uint8Array.from(h)
    const fhd = h[0]
    const singleSegment = (fhd >> 5) & 1
    const dictBytes = [0, 1, 2, 4][fhd & 3]
    const fcsFlag = fhd >> 6
    const fcsBytes = fcsFlag === 0 ? singleSegment : 1 << fcsFlag
    this.checksum = ((fhd >> 2) & 1) === 1
    let at = 1
    let window = 0
    if (!singleSegment) {
      const wd = h[at++]
      const base = 2 ** (10 + (wd >> 3))
      window = base + (base / 8) * (wd & 7)
    }
    let dict = 0
    for (let k = 0; k < dictBytes; k++) dict += h[at++] * 2 ** (8 * k)
    if (dict !== 0) throw this.damaged() // no dictionaries
    let contentSize = -1
    if (fcsBytes) {
      contentSize = 0
      for (let k = 0; k < fcsBytes; k++) contentSize += h[at++] * 2 ** (8 * k)
      if (fcsBytes === 2) contentSize += 256
    }
    if (contentSize >= 0 && this.produced + contentSize > this.options.maxOutput) throw this.options.tooLarge()
    if (singleSegment) window = contentSize
    this.blockMax = Math.min(MAX_BLOCK, Math.max(window, 1))
    if (!singleSegment) {
      // No back reference within the output cap reaches further back than the cap, so a larger window is never
      // needed: declare the smallest one that covers the cap instead. This applies whether or not the frame declares
      // its content size (one that does was already checked against the cap above).
      const log = Math.max(10, Math.ceil(Math.log2(Math.max(this.options.maxOutput, 1))))
      if (2 ** log < window && log <= 41) {
        out[1] = (log - 10) << 3
        window = 2 ** log
      }
    }
    if (window > MAX_ZSTD_WINDOW) {
      throw new PackageError('unsupported', 'This deck package (.apkg) is compressed in a way that needs too much memory to unpack.')
    }
    this.window = Math.max(window, MIN_WINDOW)
    this.cappedBlockMax = Math.min(MAX_BLOCK, Math.max(window, 1))
    return out
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** Decompresses a whole Zstandard input held in memory, producing at most `options.maxOutput` bytes. */
export async function decompressBounded(input: Uint8Array, options: BoundedZstdOptions): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  const z = new BoundedZstd(options, (c) => {
    chunks.push(c)
  })
  const STEP = 64 * 1024
  for (let at = 0; at < input.length; at += STEP) {
    await z.push(input.subarray(at, at + STEP))
    // Each step is cheap (its work is bounded), but a large input is many steps: let other work in between.
    if (input.length > STEP) {
      await yieldToEventLoop()
      options.checkAborted?.()
    }
  }
  await z.end()
  return concat(chunks)
}
