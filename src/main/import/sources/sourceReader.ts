/**
 * Child-process entry for reading a source file (built as its own entry, out/main/sourceReader.js).
 *
 * The parent (`readSource` in readSource.ts) forks this with ELECTRON_RUN_AS_NODE=1, sends one `SourceReaderRequest`,
 * and kills the process if no `SourceReaderReply` arrives within its time limit or the read is cancelled. The
 * formats' parsers are linear and bounded, but they run on untrusted files; the kill is what guarantees a read ends.
 */
import { extractSource } from './extract'
import { SourceError, type SourceErrorCode, type SourceText } from './types'

export interface SourceReaderRequest {
  path: string
}

export type SourceReaderReply =
  | { ok: true; source: SourceText }
  | { ok: false; code: SourceErrorCode; message: string; detail?: string }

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
  // Exit with the parent: an orphaned reader must not keep running.
  process.on('disconnect', () => process.exit(0))
  process.once('message', (request: SourceReaderRequest) => {
    void handle(request).then((reply) => send(reply, undefined, {}, () => process.exit(0)))
  })
}
