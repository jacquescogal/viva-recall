import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { PackageImportOptions, PackageImportPlan } from '@shared/types'
import type { ExistingCards } from '../plan'
import type { PackageImage } from './media'
import type { FromPackageWorker, PreviewImage, ToPackageWorker } from './packageWorker'
import type { PackageSchedule, PreparedPackageImport } from './prepare'
import { cancelled } from './readCollectionInChild'
import { damaged, PackageError, type PackageErrorCode, type PackageLimits } from './types'

/**
 * The main-thread side of a deck package import session: one worker thread (packageWorker.ts) that reads the package
 * and keeps its contents, and answers plan, prepare and image requests one at a time. Every request has a time limit
 * and an optional AbortSignal. A request that is cancelled or passes its limit rejects at once; the worker is told to
 * abort (stopping the collection reader and any decode), then terminated after `CANCEL_GRACE_MS`, and the session is
 * closed: open the package again to go on.
 */

/** Time allowed to read a package and check its images (the reads inside have their own, shorter limits). */
export const OPEN_TIMEOUT_MS = 10 * 60_000
/** Time allowed to plan, or to plan and replay the history for a commit. */
export const PLAN_TIMEOUT_MS = 3 * 60_000
/** How long a cancelled worker may take to stop its own work before it is terminated. */
export const CANCEL_GRACE_MS = 1_000

/**
 * The worker's script, built as its own entry next to the main bundle (out/main/packageWorker.js). `VR_PACKAGE_WORKER`
 * overrides it; the vitest config points it at a bundle it builds for tests.
 */
export function packageWorkerPath(): string {
  return process.env.VR_PACKAGE_WORKER || join(__dirname, 'packageWorker.js')
}

export interface SessionCallOptions {
  /** Aborting rejects with a `cancelled` error and closes the session. */
  signal?: AbortSignal
  /** Overrides the request's default time limit. */
  timeoutMs?: number
}

export interface OpenOptions extends SessionCallOptions {
  limits?: Partial<PackageLimits>
  /** Folder for the read's temporary collection copy. */
  tempDir?: string
  /** Overall time for the image checks; defaults to `mediaBudgetMs` of the package's media. */
  mediaBudgetMs?: number
  /** Called with the worker's thread id once it has started, and when it has exited (for tests). */
  onWorker?: { start?: (threadId: number) => void; exit?: (threadId: number) => void }
  /** Called with the collection reader's process id while one runs (for tests). */
  onReader?: (pid: number | null) => void
}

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

const tooSlow = (): PackageError => new PackageError('unsupported', 'This deck package (.apkg) takes too long to prepare for import.')
const closedError = (): PackageError => new PackageError('cancelled', 'This deck package (.apkg) is no longer open. Open it again to import it.')

/** A request without its id (cancel is not a request). */
type Request = ToPackageWorker extends infer T ? (T extends { type: 'cancel' } ? never : Omit<T, 'id'>) : never

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: unknown) => void
}

export class PackageSession {
  private readonly worker: Worker
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private readerPid: number | null = null
  private closedFlag = false
  private terminated = false
  /** A request was cancelled or timed out: the session closes once the worker answers it, or after the grace. */
  private stopping = false
  private exited: Promise<void>

  private constructor(private readonly opts: OpenOptions) {
    const script = packageWorkerPath()
    // A missing script is a broken build, not a damaged package.
    if (!existsSync(script)) throw new Error(`The package worker is missing: ${script}`)
    this.worker = new Worker(script)
    const id = this.worker.threadId
    opts.onWorker?.start?.(id)
    this.worker.on('message', (m: FromPackageWorker) => this.onMessage(m))
    // Always listened for: an error must never be an unhandled 'error' event.
    this.worker.on('error', (e: Error & { code?: string }) => {
      const error =
        e.code === 'ERR_WORKER_OUT_OF_MEMORY'
          ? new PackageError('too_large', 'This deck package (.apkg) is too large to import: preparing it needs more memory than is available.', { cause: e })
          : damaged('it can’t be prepared for import', e)
      this.fail(error)
    })
    this.exited = new Promise((resolve) =>
      this.worker.once('exit', () => {
        this.killReader()
        this.fail(damaged('it can’t be prepared for import', new Error('package worker exited')))
        opts.onWorker?.exit?.(id)
        resolve()
      })
    )
  }

  /** Reads the package at `path` and checks its images in a new session's worker. Rejects with a `PackageError`. */
  static async open(path: string, opts: OpenOptions = {}): Promise<PackageSession> {
    if (opts.signal?.aborted) throw cancelled(opts.signal.reason)
    const session = new PackageSession(opts)
    try {
      await session.request(
        { type: 'open', path, limits: opts.limits, tempDir: opts.tempDir, mediaBudgetMs: opts.mediaBudgetMs },
        opts.signal,
        opts.timeoutMs ?? OPEN_TIMEOUT_MS
      )
    } catch (e) {
      // A stopped request's session closes itself once the worker has stopped its own work (see `stop`).
      if (!session.stopping) session.close()
      throw e
    }
    return session
  }

  /** Whether the session can no longer be used (closed, cancelled, timed out or crashed). */
  get closed(): boolean {
    return this.closedFlag
  }

  /** The preview of an import with these options against `existing`. */
  plan(options: PackageImportOptions, existing: ExistingCards, call: SessionCallOptions = {}): Promise<PackageImportPlan> {
    return this.request({ type: 'plan', options, existing }, call.signal, call.timeoutMs ?? PLAN_TIMEOUT_MS) as Promise<PackageImportPlan>
  }

  /** The plan for a commit, its cards' histories replayed. */
  prepare(options: PackageImportOptions, existing: ExistingCards, schedule: PackageSchedule, call: SessionCallOptions = {}): Promise<PreparedPackageImport> {
    return this.request({ type: 'prepare', options, existing, schedule }, call.signal, call.timeoutMs ?? PLAN_TIMEOUT_MS) as Promise<PreparedPackageImport>
  }

  /** A planned image's bytes, read again and checked against its size and hash. */
  readImage(image: PackageImage, call: SessionCallOptions & { timeoutMs: number }): Promise<Uint8Array> {
    return this.request({ type: 'readImage', image }, call.signal, call.timeoutMs) as Promise<Uint8Array>
  }

  /**
   * The package's checked image with this hash, read again and checked against its size and hash, for a preview;
   * null when the package has no such image.
   */
  previewImage(hash: string, call: SessionCallOptions & { timeoutMs: number }): Promise<PreviewImage | null> {
    return this.request({ type: 'previewImage', hash }, call.signal, call.timeoutMs) as Promise<PreviewImage | null>
  }

  /** Terminates the worker (and any collection reader it runs); pending requests reject. */
  close(): void {
    if (this.terminated) return
    this.terminated = true
    this.closedFlag = true
    this.fail(closedError())
    this.killReader()
    void this.worker.terminate()
  }

  /** Resolves once the worker has exited (for tests). */
  whenExited(): Promise<void> {
    return this.exited
  }

  private killReader(): void {
    const pid = this.readerPid
    this.readerPid = null
    if (pid === null) return
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Already gone.
    }
  }

  private fail(error: unknown): void {
    this.closedFlag = true
    const all = [...this.pending.values()]
    this.pending.clear()
    for (const p of all) p.reject(error)
  }

  private onMessage(m: FromPackageWorker): void {
    if (m.type === 'reader') {
      this.readerPid = m.pid
      this.opts.onReader?.(m.pid)
      return
    }
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.type === 'result') p.resolve(m.value)
    else if (m.code && (CODES as readonly string[]).includes(m.code)) p.reject(new PackageError(m.code as PackageErrorCode, m.message))
    else p.reject(new Error(m.message))
  }

  /** Stops the worker's request `id`: asks it to abort, then terminates it after the grace period. */
  private stop(id: number): void {
    this.closedFlag = true
    this.stopping = true
    try {
      this.worker.postMessage({ type: 'cancel', id } satisfies ToPackageWorker)
    } catch {
      // Already gone.
    }
    const timer = setTimeout(() => this.close(), CANCEL_GRACE_MS)
    timer.unref()
    // Once the worker has answered the cancelled request, nothing of it runs any more: close now.
    const waiting = { resolve: () => this.close(), reject: () => this.close() }
    this.pending.set(id, waiting)
  }

  private request(message: Request, signal: AbortSignal | undefined, timeoutMs: number): Promise<unknown> {
    if (this.closedFlag) return Promise.reject(closedError())
    if (signal?.aborted) return Promise.reject(cancelled(signal.reason))
    const id = this.nextId++
    return new Promise<unknown>((resolve, reject) => {
      let settled = false
      const finish = (): void => {
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
      }
      const timer = setTimeout(() => {
        if (settled) return
        finish()
        this.stop(id)
        reject(tooSlow())
      }, timeoutMs)
      const onAbort = (): void => {
        if (settled) return
        finish()
        this.stop(id)
        reject(cancelled(signal?.reason))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.pending.set(id, {
        resolve: (v) => {
          if (settled) return
          finish()
          resolve(v)
        },
        reject: (e) => {
          if (settled) return
          finish()
          reject(e)
        }
      })
      this.worker.postMessage({ ...message, id } as ToPackageWorker)
    })
  }
}
