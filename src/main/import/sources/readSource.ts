/**
 * Main-process side of reading a source file (R-043): checks what it can without reading the file (its type and
 * size), then runs the read in a child process that can be killed (sourceReader.ts) with a time limit derived from
 * the file's size. T-119 calls this through IPC.
 */
import { fork, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  cantOpen,
  fileTooLarge,
  MAX_SOURCE_BYTES,
  MEMORY_LIMIT_REACHED,
  notAFile,
  readCancelled,
  readTimedOut,
  SOURCE_READER_HEAP_MB,
  SOURCE_READER_MEMORY_MB,
  sourceTimeoutMs
} from './limits'
import { formatFor, unsupportedType } from './registry'
import type { SourceReaderReply, SourceReaderRequest } from './sourceReader'
import { SOURCE_ERROR_CODES, SourceError, type SourceText } from './types'

/**
 * The child's script. Built as its own entry next to the main bundle (out/main/sourceReader.js, inside app.asar when
 * packaged). `VR_SOURCE_READER` overrides it; the vitest config points it at a bundle it builds for tests.
 */
export function sourceReaderPath(): string {
  return process.env.VR_SOURCE_READER || join(__dirname, 'sourceReader.js')
}

/** The binary that runs the child: this process's own (Electron's). `VR_SOURCE_READER_EXEC` overrides it in tests. */
const readerExecPath = (): string => process.env.VR_SOURCE_READER_EXEC || process.execPath

export interface ReadSourceOptions {
  /** Aborting kills the reader and rejects with a `cancelled` `SourceError`. */
  signal?: AbortSignal
  /** Time limit; defaults to `sourceTimeoutMs` of the file's size. */
  timeoutMs?: number
  /** Called with the reader's process id once it has started (tests). */
  onStart?: (pid: number) => void
}

/** What V8 writes to stderr when a heap limit is hit. */
const OUT_OF_MEMORY = /heap out of memory|out of memory|Allocation failed/i

const outOfMemory = (limitMb: number): SourceError =>
  new SourceError('too_large', `This file is too large to read: reading it needs more than the ${limitMb} MB of memory allowed.`)

/**
 * A PDF that fills the reader's heap: a PDF small enough to read only does that by holding a huge amount of text or
 * of structure, so that is what the message says, rather than a size the user can't see in the file.
 */
const pdfOutOfHeap = (): SourceError =>
  new SourceError(
    'too_large',
    `This PDF has too much text or is too complex to read: reading it needs more than the ${SOURCE_READER_HEAP_MB} MB of memory allowed.`
  )

/**
 * Readers still running. If the app exits mid-read they go with it (one stuck in a parse can't see its parent go);
 * one 'exit' listener serves them all, so any number of reads can run at once.
 */
const liveChildren = new Set<ChildProcess>()
const killLiveChildren = (): void => {
  for (const c of liveChildren) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL')
}
/** How many readers are running (tests). */
export const liveSourceReaders = (): number => liveChildren.size

function trackChild(child: ChildProcess): void {
  if (!liveChildren.size) process.on('exit', killLiveChildren)
  liveChildren.add(child)
}
function untrackChild(child: ChildProcess): void {
  if (liveChildren.delete(child) && !liveChildren.size) process.removeListener('exit', killLiveChildren)
}

const failed = (cause?: unknown): SourceError => new SourceError('failed', 'This file can’t be read.', { cause })

const isSourceText = (s: unknown): s is SourceText => {
  const v = s as SourceText
  return (
    !!v &&
    typeof v.kind === 'string' &&
    typeof v.characters === 'number' &&
    Array.isArray(v.sections) &&
    v.sections.every((x) => !!x && typeof x.label === 'string' && typeof x.text === 'string')
  )
}

/**
 * Reads the source file at `path` into its kind and text sections. Rejects with a `SourceError` whose message is
 * written for the user: an unsupported type or a file over 20 MB without starting a reader; otherwise whatever the
 * reader refused it for, `timeout` if it ran out of time, `cancelled` if `signal` aborted (the reader is killed in
 * both cases, and the call settles once it has exited), `too_large` if the reader ran out of memory, or `failed` if
 * it stopped without answering. On the reader's answer the call settles at once and the reader is killed; it may not
 * have been reaped yet when the call settles (it is still tracked, and killed if the app exits first). A missing
 * reader script (a broken build) rejects with a plain `Error`.
 */
export async function readSource(path: string, options: ReadSourceOptions = {}): Promise<SourceText> {
  const format = formatFor(path)
  if (!format) throw unsupportedType()
  let size: number
  try {
    const s = await stat(path)
    if (!s.isFile()) throw notAFile()
    size = s.size
  } catch (e) {
    throw e instanceof SourceError ? e : cantOpen(e)
  }
  if (size > MAX_SOURCE_BYTES) throw fileTooLarge(size)
  const script = sourceReaderPath()
  if (!existsSync(script)) throw new Error(`The source reader is missing: ${script}`)
  const { signal } = options
  if (signal?.aborted) throw readCancelled(signal.reason)
  const timeoutMs = options.timeoutMs ?? sourceTimeoutMs(size)

  return new Promise<SourceText>((resolve, reject) => {
    // Electron's binary as plain Node, like the deck package collection reader (readCollectionInChild.ts), with its
    // heap capped so a file that needs too much memory ends the reader, not the app's memory, and with code
    // generation from strings (eval, new Function) turned off for everything it runs.
    const child = fork(script, [], {
      execPath: readerExecPath(),
      execArgv: [`--max-old-space-size=${SOURCE_READER_HEAP_MB}`, '--disallow-code-generation-from-strings'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      serialization: 'advanced'
    })
    trackChild(child)
    // The end of what it wrote to stderr, passed on to ours, to tell running out of memory from other failures.
    let stderrTail = ''
    child.stderr?.on('data', (chunk: Buffer) => {
      process.stderr.write(chunk)
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4096)
    })
    let outcome: { ok: true; source: SourceText } | { ok: false; error: Error } | undefined
    let settled = false
    const kill = (): void => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
    const settle = (o: NonNullable<typeof outcome>): void => {
      if (!outcome) outcome = o
    }
    /** Settles the call now (once), with the outcome so far. */
    const finish = (): void => {
      if (settled || !outcome) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (outcome.ok) resolve(outcome.source)
      else reject(outcome.error)
    }
    const timer = setTimeout(() => {
      settle({ ok: false, error: readTimedOut(timeoutMs) })
      kill()
    }, timeoutMs)
    const onAbort = (): void => {
      settle({ ok: false, error: readCancelled(signal?.reason) })
      kill()
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    child.once('spawn', () => {
      if (child.pid !== undefined) options.onStart?.(child.pid)
      const request: SourceReaderRequest = { path }
      child.send(request)
    })
    // The first message is the answer, good or bad: settle on it and stop the reader, whatever it does next.
    child.once('message', (reply: SourceReaderReply) => {
      if (reply && reply.ok === true && isSourceText(reply.source)) settle({ ok: true, source: reply.source })
      else if (reply && reply.ok === false && SOURCE_ERROR_CODES.includes(reply.code) && typeof reply.message === 'string') {
        settle({ ok: false, error: new SourceError(reply.code, reply.message, { cause: reply.detail ? new Error(reply.detail) : undefined }) })
      } else settle({ ok: false, error: failed(new Error('the source reader sent an unexpected reply')) })
      kill()
      finish()
    })
    child.on('error', (e) => {
      // A failed spawn emits 'error' and 'close' but never 'exit'.
      settle({ ok: false, error: failed(e) })
      kill()
    })
    // 'close' always comes (after 'exit' and the IPC channel closing, or after a failed spawn). A timeout or an abort
    // settles here, once the reader has exited, so none outlives the call.
    child.once('close', (code, sig) => {
      untrackChild(child)
      if (stderrTail.includes(MEMORY_LIMIT_REACHED)) settle({ ok: false, error: outOfMemory(SOURCE_READER_MEMORY_MB) })
      if (OUT_OF_MEMORY.test(stderrTail)) settle({ ok: false, error: format.kind === 'pdf' ? pdfOutOfHeap() : outOfMemory(SOURCE_READER_HEAP_MB) })
      settle({ ok: false, error: failed(new Error(`source reader exited (${sig ?? code})`)) })
      finish()
    })
  })
}
