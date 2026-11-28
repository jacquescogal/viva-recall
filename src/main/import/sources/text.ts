/**
 * Plain text (.txt) and Markdown (.md) sources. Text is UTF-16 when it starts with a UTF-16 byte-order mark and UTF-8
 * otherwise; anything else, and binary data, is refused. Markdown is split at its ATX headings (`#` to `######`)
 * outside fenced code blocks. Everything here is linear in the file's size: no regular expression runs over a line.
 */
import { isBlank, sectionsAtHeadings, WHOLE_FILE, headingLabel, type Block, type SourceFile, type SourceFormat, type TextBudget } from './format'
import { SourceError, type SourceSection } from './types'
import { swapBytes } from './xml'

const notUnicode = (cause?: unknown): SourceError =>
  new SourceError('not_text', 'This file can’t be read: it isn’t UTF-8 or UTF-16 text. Save it as UTF-8 and try again.', { cause })
const binary = (): SourceError => new SourceError('not_text', 'This file can’t be read: it isn’t a text file.')

/** Share of control characters (other than tab, line feed, carriage return and form feed) that marks a file as binary. */
const MAX_CONTROL_SHARE = 0.01

/** Decodes a text file's bytes, refusing invalid text and binary data. */
export function decodeText(bytes: Uint8Array): string {
  let text: string
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le', { fatal: true }).decode(bytes.subarray(2))
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      text = new TextDecoder('utf-16le', { fatal: true }).decode(swapBytes(bytes.subarray(2)))
    } else {
      // No mark: UTF-8. A NUL byte never occurs in text (it does in UTF-16 without a mark, and in binary files).
      if (bytes.includes(0)) throw binary()
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
    }
  } catch (e) {
    if (e instanceof SourceError) throw e
    throw notUnicode(e)
  }
  let controls = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c === 0) throw binary()
    if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d && c !== 0x0c) || c === 0x7f) controls++
  }
  if (controls > text.length * MAX_CONTROL_SHARE) throw binary()
  return text
}

async function readText(file: SourceFile, budget: TextBudget): Promise<string> {
  const text = decodeText(await file.readAll())
  // Nothing but whitespace: no text, however long (the budget's total guard would call it too long).
  if (isBlank(text)) return ''
  budget.add(text)
  return text
}

/** The heading text if `line` is an ATX heading (`# Title`, `## Title ##`), else undefined. */
export function atxHeading(line: string): string | undefined {
  let i = 0
  while (i < 3 && line[i] === ' ') i++
  let level = 0
  while (line[i + level] === '#') level++
  if (level < 1 || level > 6) return undefined
  const after = line[i + level]
  if (after !== undefined && after !== ' ' && after !== '\t') return undefined
  let text = line.slice(i + level).trim()
  // An optional closing run of #s, after a space.
  let end = text.length
  while (end > 0 && text[end - 1] === '#') end--
  if (end < text.length && (end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t')) text = text.slice(0, end).trim()
  return text ? text : undefined
}

/** The fence character and length if `line` opens or closes a fenced code block. */
function fence(line: string): { char: string; length: number } | undefined {
  let i = 0
  while (i < 3 && line[i] === ' ') i++
  const char = line[i]
  if (char !== '`' && char !== '~') return undefined
  let length = 0
  while (line[i + length] === char) length++
  if (length < 3) return undefined
  // A backtick fence's info string can't hold a backtick (CommonMark): "```a`b" is inline code, not a fence.
  if (char === '`' && line.indexOf('`', i + length) >= 0) return undefined
  return { char, length }
}

/** True if `line` holds nothing but `char`s and surrounding spaces: a closing fence carries no info string. */
function onlyFence(line: string, char: string): boolean {
  const t = line.trim()
  for (let i = 0; i < t.length; i++) if (t[i] !== char) return false
  return true
}

/** Splits Markdown at its headings. */
export function markdownSections(text: string): SourceSection[] {
  const blocks: Block[] = []
  let open: { char: string; length: number } | undefined
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const f = fence(line)
    if (open) {
      if (f && f.char === open.char && f.length >= open.length && onlyFence(line, f.char)) open = undefined
      blocks.push({ text: line })
      continue
    }
    if (f) {
      open = f
      blocks.push({ text: line })
      continue
    }
    const heading = atxHeading(line)
    blocks.push(heading ? { text: line, heading: headingLabel(heading) } : { text: line })
  }
  return sectionsAtHeadings(blocks)
}

export const txtFormat: SourceFormat = {
  kind: 'txt',
  extensions: ['.txt'],
  async extract(file, budget) {
    return [{ label: WHOLE_FILE, text: await readText(file, budget) }]
  }
}

export const mdFormat: SourceFormat = {
  kind: 'md',
  extensions: ['.md'],
  async extract(file, budget) {
    return markdownSections(await readText(file, budget))
  }
}
