/**
 * Reads a source file into sections. Runs in the source reader process (sourceReader.ts); `readSource` (readSource.ts)
 * is the main-process side. The file is read in place, by path: never copied, no temporary file, nothing written.
 * `extractSource` opens it to check its size and gives formats a handle to read it whole (.txt, .md); the zip reader
 * behind .docx and .pptx opens it again for its directory and for each part it unpacks.
 */
import { constants } from 'node:fs'
import { open, type FileHandle } from 'node:fs/promises'
import { cleanText, TextBudget, type SourceFile } from './format'
import { cantOpen, fileTooLarge, MAX_SOURCE_BYTES, MAX_SOURCE_CHARACTERS, noText, notAFile, textTooLong } from './limits'
import { formatFor, unsupportedType } from './registry'
import { countCharacters, SourceError, type SourceText } from './types'

async function readAll(fh: FileHandle, size: number): Promise<Uint8Array> {
  const buf = new Uint8Array(Math.min(size, MAX_SOURCE_BYTES))
  let done = 0
  while (done < buf.length) {
    const { bytesRead } = await fh.read(buf, done, buf.length - done, done).catch((e: unknown) => {
      throw cantOpen(e)
    })
    if (bytesRead === 0) throw new SourceError('io', 'This file changed while it was being read. Try again.')
    done += bytesRead
  }
  return buf
}

/** Reads the source at `path`, refusing it with a `SourceError` that names the limit it hits, if any. */
export async function extractSource(path: string): Promise<SourceText> {
  const format = formatFor(path)
  if (!format) throw unsupportedType()
  let fh: FileHandle
  try {
    // Non-blocking, so that a named pipe given as a file can't hold up the open.
    fh = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  } catch (e) {
    throw cantOpen(e)
  }
  let raw
  try {
    const stat = await fh.stat()
    if (!stat.isFile()) throw notAFile()
    if (stat.size > MAX_SOURCE_BYTES) throw fileTooLarge(stat.size)
    const file: SourceFile = { path, size: stat.size, readAll: () => readAll(fh, stat.size) }
    raw = await format.extract(file, new TextBudget())
  } finally {
    await fh.close().catch(() => {})
  }
  const sections = raw.map((s) => ({ label: s.label, text: cleanText(s.text) })).filter((s) => s.text !== '')
  if (!sections.length) throw noText()
  let characters = 0
  for (const s of sections) characters += countCharacters(s.text)
  if (characters > MAX_SOURCE_CHARACTERS) throw textTooLong()
  return { kind: format.kind, sections, characters }
}
