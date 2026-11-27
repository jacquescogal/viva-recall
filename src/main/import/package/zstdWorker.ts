/**
 * Worker-thread entry for Zstandard decoding (built as its own entry, out/main/zstdWorker.js).
 *
 * The main process (`ZstdDecoder` in zstdDecoder.ts) runs every decode of a newer-format package here, because fzstd
 * can be made to spin inside one synchronous call: a compressed block's sequences can claim huge match lengths with
 * no input behind them, and fzstd runs each match copy to its full length. Nothing outside the decoder can see that,
 * so the main process puts a wall-clock limit on each decode and terminates this thread when it passes it.
 *
 * `BoundedZstd` still runs here, so the window cap, the output cap and the work budget bound this thread's memory and
 * output. Output goes back in batches of up to `BATCH` bytes (their buffers transferred), each waiting for the main
 * process's `credit` before the next is sent, and each input chunk is acknowledged with `consumed` once decoded, so
 * neither side queues more than one batch or one chunk.
 */
import { parentPort } from 'node:worker_threads'
import { PackageError } from './types'
import { BoundedZstd } from './zstd'

export type ToWorker =
  | { type: 'start'; maxOutput: number; what: string }
  | { type: 'input'; chunk: Uint8Array }
  | { type: 'end' }
  | { type: 'credit' }

export type FromWorker =
  | { type: 'consumed' }
  | { type: 'data'; chunk: Uint8Array }
  | { type: 'done'; size: number }
  | { type: 'error'; tooLarge: boolean; code: string; message: string }

/** Output bytes sent per message. */
const BATCH = 1024 * 1024

/** The caller's too-large error is made in the main process; this only marks that the cap was passed. */
class TooLarge extends PackageError {
  constructor() {
    super('too_large', 'too large')
  }
}

if (parentPort) {
  const port = parentPort
  const post = (m: FromWorker, transfer: ArrayBuffer[] = []): void => port.postMessage(m, transfer)
  let zstd: BoundedZstd | null = null
  let batch = new Uint8Array(BATCH)
  let filled = 0
  let credit: (() => void) | null = null

  const send = (): Promise<void> => {
    if (filled === 0) return Promise.resolve()
    const chunk = batch.subarray(0, filled)
    batch = new Uint8Array(BATCH)
    filled = 0
    return new Promise<void>((resolve) => {
      credit = resolve
      post({ type: 'data', chunk }, [chunk.buffer as ArrayBuffer])
    })
  }

  const sink = async (data: Uint8Array): Promise<void> => {
    let at = 0
    while (at < data.length) {
      const n = Math.min(BATCH - filled, data.length - at)
      batch.set(data.subarray(at, at + n), filled)
      filled += n
      at += n
      if (filled === BATCH) await send()
    }
  }

  const handle = async (m: ToWorker): Promise<void> => {
    if (m.type === 'start') {
      filled = 0
      zstd = new BoundedZstd({ maxOutput: m.maxOutput, what: m.what, tooLarge: () => new TooLarge() }, sink)
    } else if (!zstd) {
      return // after an error, until the next start
    } else if (m.type === 'input') {
      await zstd.push(m.chunk)
      post({ type: 'consumed' })
    } else if (m.type === 'end') {
      await zstd.end()
      await send()
      post({ type: 'done', size: zstd.size })
      zstd = null
    }
  }

  let queue = Promise.resolve()
  port.on('message', (m: ToWorker) => {
    if (m.type === 'credit') {
      const c = credit
      credit = null
      c?.()
      return
    }
    queue = queue
      .then(() => handle(m))
      .catch((e: unknown) => {
        zstd = null
        post({
          type: 'error',
          tooLarge: e instanceof TooLarge,
          code: e instanceof PackageError ? e.code : 'damaged',
          message: e instanceof Error ? e.message : String(e)
        })
      })
  })
}
