import { fork } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { CollectionData } from './collection'
import type { ReaderReply, ReaderRequest } from './collectionReader'
import { damaged, PackageError, type CollectionFormat, type PackageErrorCode } from './types'

/**
 * Runs the collection read in a child process that can be killed (see collectionReader.ts). A crafted SQLite file can
 * keep SQLite busy inside one native call, which no check before it and no worker thread can interrupt; this
 * process's timeout and kill are what guarantee that reading a package ends.
 */

const MB = 1024 * 1024
/** Time allowed for any collection, however small. */
export const BASE_TIMEOUT_MS = 30_000
/** Extra time per MB of collection file. */
export const TIMEOUT_MS_PER_MB = 200
/** Most time allowed for any collection. */
export const MAX_TIMEOUT_MS = 5 * 60_000

/** How long a collection file of `bytes` may take to read: 30 s plus 0.2 s per MB, at most 5 minutes. */
export const collectionTimeoutMs = (bytes: number): number =>
  Math.min(BASE_TIMEOUT_MS + Math.ceil((bytes / MB) * TIMEOUT_MS_PER_MB), MAX_TIMEOUT_MS)

/**
 * The child's script. Built as its own entry next to the main bundle (out/main/collectionReader.js, inside app.asar
 * when packaged). `VR_COLLECTION_READER` overrides it; the vitest config points it at a bundle it builds for tests.
 */
export function collectionReaderPath(): string {
  return process.env.VR_COLLECTION_READER || join(__dirname, 'collectionReader.js')
}

/** The binary that runs the child: this process's own (Electron's). `VR_COLLECTION_READER_EXEC` overrides it in tests. */
const readerExecPath = (): string => process.env.VR_COLLECTION_READER_EXEC || process.execPath

export interface ChildReadOptions {
  /** Time limit; defaults to `collectionTimeoutMs` of the file's size. */
  timeoutMs: number
  /** Called with the child's process id once it has started. */
  onStart?: (pid: number) => void
  /** Aborting kills the child and rejects with a `cancelled` `PackageError`. */
  signal?: AbortSignal
  /** The collection's format; defaults to `'legacy'`. */
  format?: CollectionFormat
}

/** The read was cancelled through its `AbortSignal`. */
export const cancelled = (cause?: unknown): PackageError =>
  new PackageError('cancelled', 'Reading this deck package (.apkg) was cancelled.', { cause })

const CODES: readonly PackageErrorCode[] = [
  'not_zip',
  'too_large',
  'too_many_entries',
  'too_many_cards',
  'no_collection',
  'newer_format',
  'unsupported',
  'damaged',
  'io',
  'cancelled'
]

/**
 * Reads the collection at `file` in a child process. Resolves with its data, or rejects with the child's
 * `PackageError`; if the child runs out of time, exits, can't be started or can't be talked to, it is killed and
 * this rejects with a `damaged` error; if `signal` aborts, it is killed and this rejects with a `cancelled` error.
 * Settles only on the child's 'close' (after it has exited, or failed to start), so no reader outlives the call.
 */
export function readCollectionInChild(file: string, maxCards: number, options: ChildReadOptions): Promise<CollectionData> {
  const script = collectionReaderPath()
  // A missing script is a broken build, not a damaged package.
  if (!existsSync(script)) return Promise.reject(new Error(`The collection reader is missing: ${script}`))
  if (options.signal?.aborted) return Promise.reject(cancelled(options.signal.reason))

  return new Promise<CollectionData>((resolve, reject) => {
    // Runs Electron's binary as plain Node (ELECTRON_RUN_AS_NODE), so better-sqlite3's Electron build loads in the
    // child. This depends on Electron's RunAsNode fuse: hardening the app by turning that fuse off breaks this read.
    const child = fork(script, [], {
      execPath: readerExecPath(),
      execArgv: [],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      serialization: 'advanced'
    })
    let outcome: { ok: true; data: CollectionData } | { ok: false; error: Error } | undefined
    const settle = (o: NonNullable<typeof outcome>): void => {
      if (!outcome) outcome = o
    }
    const kill = (): void => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
    // If the app exits mid-read, take the reader with it: one stuck in SQLite can't see its parent go.
    process.once('exit', kill)
    const timer = setTimeout(() => {
      settle({ ok: false, error: damaged('its card collection takes too long to read') })
      kill()
    }, options.timeoutMs)
    const onAbort = (): void => {
      settle({ ok: false, error: cancelled(options.signal?.reason) })
      kill()
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    child.once('spawn', () => {
      if (child.pid !== undefined) options.onStart?.(child.pid)
      const request: ReaderRequest = { file, maxCards, format: options.format ?? 'legacy' }
      child.send(request)
    })
    child.once('message', (reply: ReaderReply) => {
      if (reply && reply.ok === true) settle({ ok: true, data: reply.data })
      else if (reply && reply.ok === false && CODES.includes(reply.code)) {
        settle({
          ok: false,
          error: new PackageError(reply.code, reply.message, { cause: reply.detail ? new Error(reply.detail) : undefined })
        })
      } else settle({ ok: false, error: damaged('its card collection can’t be read') })
    })
    child.on('error', (e) => {
      // A failed spawn (ENOENT, EAGAIN, EMFILE) emits 'error' and 'close' but never 'exit'.
      settle({ ok: false, error: damaged('its card collection can’t be read', e) })
      kill()
    })
    // 'close' follows 'exit' once the IPC channel has closed, so the reply has arrived by then; it also follows a
    // failed spawn. It is the one event that always comes, so the call settles and cleans up here.
    child.once('close', (code, signal) => {
      clearTimeout(timer)
      process.removeListener('exit', kill)
      options.signal?.removeEventListener('abort', onAbort)
      settle({
        ok: false,
        error: damaged('its card collection can’t be read', new Error(`collection reader exited (${signal ?? code})`))
      })
      if (outcome?.ok) resolve(outcome.data)
      else reject(outcome?.error)
    })
  })
}
