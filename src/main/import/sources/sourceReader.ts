/**
 * Child-process entry for reading a source file (built as its own entry, out/main/sourceReader.js).
 *
 * The parent (`readSource` in readSource.ts) forks this with ELECTRON_RUN_AS_NODE=1, sends one `SourceReaderRequest`,
 * and kills the process if no `SourceReaderReply` arrives within its time limit or the read is cancelled. The
 * formats' parsers run on untrusted files; the kill is what guarantees a read ends. Before reading, the process locks
 * itself down (`lockDown`): it can't fetch, can't load a native canvas module, and stops itself if its memory, not
 * just its JavaScript heap, grows past `SOURCE_READER_MEMORY_MB`.
 */
import Module from 'node:module'
import { Worker } from 'node:worker_threads'
import { extractSource } from './extract'
import { MEMORY_LIMIT_REACHED, SOURCE_READER_MEMORY_MB } from './limits'
import { SourceError, type SourceErrorCode, type SourceText } from './types'

export interface SourceReaderRequest {
  path: string
}

export type SourceReaderReply =
  | { ok: true; source: SourceText }
  | { ok: false; code: SourceErrorCode; message: string; detail?: string }

/**
 * Watches the whole process's memory from a thread of its own (a parse can hold the main thread for as long as it
 * runs) and stops the process once it passes `limitMb`. Decoded PDF streams and other buffers live outside the
 * JavaScript heap, so the heap cap alone doesn't bound them.
 */
const MEMORY_GUARD = `
const { workerData } = require('node:worker_threads')
const { writeSync } = require('node:fs')
setInterval(() => {
  if (process.memoryUsage.rss() <= workerData.limit) return
  try { writeSync(2, workerData.message + '\\n') } catch {}
  process.kill(process.pid, 'SIGKILL')
}, 25)
`

/** Packages no format may load: pdfjs tries a native canvas module it never needs for text. */
const DENIED_MODULES = new Set(['@napi-rs/canvas', 'canvas'])

function lockDown(): void {
  new Worker(MEMORY_GUARD, { eval: true, workerData: { limit: SOURCE_READER_MEMORY_MB * 1024 * 1024, message: MEMORY_LIMIT_REACHED } }).unref()
  // Nothing in a source is ever fetched: take away the network globals a parser could reach for.
  for (const name of ['fetch', 'WebSocket', 'EventSource', 'XMLHttpRequest']) delete (globalThis as Record<string, unknown>)[name]
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown }
  const load = loader._load
  loader._load = function (request: string, ...rest: unknown[]) {
    if (DENIED_MODULES.has(request)) throw new Error(`the source reader doesn't load ${request}`)
    return load.call(this, request, ...rest)
  }
}

async function handle(request: SourceReaderRequest): Promise<SourceReaderReply> {
  try {
    return { ok: true, source: await extractSource(request.path) }
  } catch (e) {
    const cause = e instanceof Error ? e.cause : undefined
    const detail = cause instanceof Error ? cause.message : e instanceof Error ? e.message : String(e)
    if (e instanceof SourceError) return { ok: false, code: e.code, message: e.message, detail }
    return { ok: false, code: 'failed', message: 'This file can’t be read.', detail }
  }
}

if (process.send) {
  const send = process.send.bind(process)
  lockDown()
  // Exit with the parent: an orphaned reader must not keep running.
  process.on('disconnect', () => process.exit(0))
  process.once('message', (request: SourceReaderRequest) => {
    void handle(request).then((reply) => send(reply, undefined, {}, () => process.exit(0)))
  })
}
