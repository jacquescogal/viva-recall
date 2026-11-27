// Test-only: decompresses a whole in-memory Zstandard input through BoundedZstd on the calling thread. The app never
// does this; every decode it runs goes through ZstdDecoder's worker thread (zstdDecoder.ts).
import { BoundedZstd, yieldToEventLoop, type BoundedZstdOptions } from '../zstd'
import { concat } from './encode'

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
