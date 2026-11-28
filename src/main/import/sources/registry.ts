/**
 * The source formats, by file extension. A new format is one module exporting a `SourceFormat` and one line here; the
 * limits, cleaning, child process and errors are shared.
 */
import { extname } from 'node:path'
import { docxFormat } from './docx'
import type { SourceFormat } from './format'
import { pdfFormat } from './pdf'
import { pptxFormat } from './pptx'
import { mdFormat, txtFormat } from './text'
import { SourceError } from './types'

export const SOURCE_FORMATS: readonly SourceFormat[] = [txtFormat, mdFormat, docxFormat, pptxFormat, pdfFormat]

/** Every extension read, lower-case with the dot, in `SOURCE_FORMATS` order. */
export const SOURCE_EXTENSIONS: readonly string[] = SOURCE_FORMATS.flatMap((f) => f.extensions)

/** The format for `path` by its extension (any letter case), if it is one that can be read. */
export function formatFor(path: string): SourceFormat | undefined {
  const ext = extname(path).toLowerCase()
  return SOURCE_FORMATS.find((f) => f.extensions.includes(ext))
}

/** ".txt, .md, .docx, .pptx or .pdf" */
const extensionList = (): string =>
  SOURCE_EXTENSIONS.length > 1 ? `${SOURCE_EXTENSIONS.slice(0, -1).join(', ')} or ${SOURCE_EXTENSIONS[SOURCE_EXTENSIONS.length - 1]}` : SOURCE_EXTENSIONS[0]

export const unsupportedType = (): SourceError =>
  new SourceError('unsupported_type', `This type of file can’t be read. Choose a ${extensionList()} file.`)
