import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { cancelled } from './readCollectionInChild'
import { damaged, PackageError, type PackageErrorCode } from './types'
import type { FromWorker, ToWorker } from './zstdWorker'

/**
 * Runs Zstandard decodes in a worker thread that can be terminated (see zstdWorker.ts). A crafted stream can keep
 * the decoder busy inside one synchronous call, which no accounting outside it can see or interrupt; this class's
 * wall-clock limit and `worker.terminate()` are what guarantee a decode ends, and the main thread never runs the
 * decoder, so it stays responsive.
 *
 * One `ZstdDecoder` serves one package read: its media list, its collection and every later `PackageMedia.read()`.
 * Decodes run one at a time on one worker, started on first use and terminated after `IDLE_MS` without work, after
 * any failed decode (a fresh one is started for the next), or by `close()`.
 */

const MB = 1024 * 1024
/** Time allowed for any decode, however small its output cap. */
export const DECODE_BASE_MS = 5_000
/** Extra time per 64 MB of output cap. */
export const DECODE_MS_PER_64MB = 1_000
/** Most time allowed for any decode. */
export const DECODE_MAX_MS = 5 * 60_000
/** An idle worker is terminated after this long. */
const IDLE_MS = 2_000

/** How long a decode whose output is capped at `maxOutput` bytes may take: 5 s plus 1 s per 64 MB, at most 5 min. */
export const decodeTimeoutMs = (maxOutput: number): number =>
  Math.min(DECODE_BASE_MS + Math.ceil(maxOutput / (64 * MB)) * DECODE_MS_PER_64MB, DECODE_MAX_MS)

/** The worker's limits: its JS heap stays small; the decoder's buffers are bounded by `BoundedZstd`. */
const RESOURCE_LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, codeRangeSizeMb: 16 }

/**
 * The worker's script, built as its own entry next to the main bundle (out/main/zstdWorker.js, inside app.asar when
 * packaged; Electron's worker threads load scripts, and what they require, from inside app.asar). `VR_ZSTD_WORKER`
 * overrides it; the vitest config points it at a bundle it builds for tests.
 */
export function zstdWorkerPath(): string {
  return process.env.VR_ZSTD_WORKER || join(__dirname, 'zstdWorker.js')
}

const PASS_ON: readonly PackageErrorCode[] = ['damaged', 'unsupported', 'too_large', 'too_many_entries']

export interface DecodeOptions {
  /** Most bytes the decode may produce. */
  maxOutput: number
  /** The error for output (or a declared size) over `maxOutput`. */
  tooLarge: () => PackageError
  /** Completes "This deck package (.apkg) is damaged: …" for a malformed stream. */
  what: string
  /** Aborting terminates the worker at once and rejects with a `cancelled` error. */
  signal?: AbortSignal
  /** Wall-clock limit; defaults to `decodeTimeoutMs(maxOutput)`. */
  timeoutMs?: number
}

export class ZstdDecoder {
  private worker: Worker | null = null
  private idle: NodeJS.Timeout | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private closed = false
  /** Called with each worker's thread id when it starts (for tests). */
  onWorkerStart?: (threadId: number) => void
  /** Called when a worker has exited (for tests). */
  onWorkerExit?: (threadId: number) => void

  constructor(private readonly defaultTimeoutMs?: number) {}

  /** Whether a worker is running now. */
  get running(): boolean {
    return this.worker !== null
  }

  /**
   * Decodes the stream `feed` produces (it calls `push` with each input chunk, awaiting each), passing the output to
   * `sink` in order; resolves with the output size. Rejects with a `PackageError`: the stream's own (`damaged`,
   * `unsupported`, `options.tooLarge()`), `unsupported` if it outlasts its time limit, `cancelled` if `signal`
   * aborts, `damaged` if the worker fails; an error thrown by `feed` or `sink` is passed on. The worker is
   * terminated on any failure.
   */
  decode(
    options: DecodeOptions,
    feed: (push: (chunk: Uint8Array) => Promise<void>) => Promise<void>,
    sink: (chunk: Uint8Array) => void | Promise<void>
  ): Promise<number> {
    const run = this.queue.then(
      () => this.run(options, feed, sink),
      () => this.run(options, feed, sink)
    )
    this.queue = run.catch(() => undefined)
    return run
  }

  /** Decodes an input held in memory into memory. */
  async decodeBytes(input: Uint8Array, options: DecodeOptions): Promise<Uint8Array> {
    const chunks: Uint8Array[] = []
    let size = 0
    const STEP = 256 * 1024
    await this.decode(
      options,
      async (push) => {
        for (let at = 0; at < input.length; at += STEP) await push(input.subarray(at, at + STEP))
      },
      (c) => {
        chunks.push(c)
        size += c.length
      }
    )
    const out = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
      out.set(c, at)
      at += c.length
    }
    return out
  }

  /** Terminates the worker; later decodes start a new one. */
  close(): void {
    this.closed = true
    this.stop()
  }

  private stop(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = null
    const w = this.worker
    this.worker = null
    if (w) void w.terminate()
  }

  private start(): Worker {
    if (this.idle) clearTimeout(this.idle)
    this.idle = null
    if (this.worker) return this.worker
    const script = zstdWorkerPath()
    // A missing script is a broken build, not a damaged package.
    if (!existsSync(script)) throw new Error(`The zstd worker is missing: ${script}`)
    const w = new Worker(script, { resourceLimits: RESOURCE_LIMITS })
    // An idle worker must not keep the app from exiting.
    w.unref()
    // Always listened for: an error while no decode is running (an idle worker) must not be an unhandled 'error' event.
    // A decode's own listener reports errors during it.
    w.on('error', () => undefined)
    const id = w.threadId
    this.onWorkerStart?.(id)
    w.once('exit', () => {
      if (this.worker === w) this.worker = null
      this.onWorkerExit?.(id)
    })
    this.worker = w
    return w
  }

  private run(
    options: DecodeOptions,
    feed: (push: (chunk: Uint8Array) => Promise<void>) => Promise<void>,
    sink: (chunk: Uint8Array) => void | Promise<void>
  ): Promise<number> {
    const { signal } = options
    if (signal?.aborted) return Promise.reject(cancelled(signal.reason))
    this.closed = false
    let worker: Worker
    try {
      worker = this.start()
    } catch (e) {
      return Promise.reject(e)
    }

    return new Promise<number>((resolve, reject) => {
      let settled = false
      let produced = 0
      /** Resolves the wait for the worker's next `consumed`. */
      let onConsumed: (() => void) | null = null
      /** Wakes a `push` waiting for `consumed` once the decode has settled. */
      let wake: () => void = () => undefined
      const settledSignal = new Promise<void>((res) => {
        wake = res
      })
      let writes = Promise.resolve()

      const cleanup = (): void => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        worker.off('message', onMessage)
        worker.off('error', onError)
        worker.off('exit', onExit)
        wake()
      }
      /** Settles exactly once; a failure always terminates the worker. */
      const fail = (error: unknown): void => {
        if (settled) return
        settled = true
        cleanup()
        if (this.worker === worker) this.stop()
        else void worker.terminate()
        reject(error)
      }
      const succeed = (size: number): void => {
        if (settled) return
        settled = true
        cleanup()
        if (this.closed) this.stop()
        else if (this.worker === worker) {
          this.idle = setTimeout(() => this.stop(), IDLE_MS)
          this.idle.unref()
        }
        resolve(size)
      }

      const timer = setTimeout(
        () => fail(new PackageError('unsupported', 'This deck package (.apkg) is compressed in a way that takes too long to unpack.')),
        options.timeoutMs ?? this.defaultTimeoutMs ?? decodeTimeoutMs(options.maxOutput)
      )
      const onAbort = (): void => fail(cancelled(signal?.reason))
      signal?.addEventListener('abort', onAbort, { once: true })

      const post = (m: ToWorker, transfer: ArrayBuffer[] = []): void => {
        if (!settled) worker.postMessage(m, transfer)
      }
      const onMessage = (m: FromWorker): void => {
        if (settled) return
        if (m.type === 'consumed') {
          const c = onConsumed
          onConsumed = null
          c?.()
        } else if (m.type === 'data') {
          const chunk = m.chunk
          produced += chunk.length
          // The worker's cap is checked here again: the main process doesn't trust it.
          if (produced > options.maxOutput) return fail(options.tooLarge())
          writes = writes.then(async () => {
            if (settled) return
            await sink(chunk)
            post({ type: 'credit' })
          })
          writes.catch(fail)
        } else if (m.type === 'done') {
          writes.then(() => (produced === m.size ? succeed(produced) : fail(damaged(options.what))), fail)
        } else if (m.tooLarge) {
          fail(options.tooLarge())
        } else if ((PASS_ON as readonly string[]).includes(m.code) && m.message.startsWith('This deck package (.apkg)')) {
          fail(new PackageError(m.code as PackageErrorCode, m.message))
        } else {
          fail(damaged(options.what, new Error(m.message)))
        }
      }
      const onError = (e: Error): void => fail(damaged(options.what, e))
      const onExit = (code: number): void => fail(damaged(options.what, new Error(`zstd worker exited (${code})`)))
      worker.on('message', onMessage)
      worker.on('error', onError)
      worker.on('exit', onExit)

      const push = async (chunk: Uint8Array): Promise<void> => {
        if (settled) throw new Error('decode stopped')
        // A copy, so the transfer can't detach the caller's buffer.
        const copy = chunk.slice()
        const consumed = new Promise<void>((res) => {
          onConsumed = res
        })
        post({ type: 'input', chunk: copy }, [copy.buffer as ArrayBuffer])
        await Promise.race([consumed, settledSignal])
        if (settled) throw new Error('decode stopped')
      }

      post({ type: 'start', maxOutput: options.maxOutput, what: options.what })
      feed(push).then(
        () => post({ type: 'end' }),
        (e: unknown) => fail(e)
      )
    })
  }
}
