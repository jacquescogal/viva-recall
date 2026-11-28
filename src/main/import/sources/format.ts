/**
 * What a source format plugs into. A format turns one open file into sections; `extractSource` (extract.ts) owns
 * everything common to all formats: the file size limit, cleaning the text, dropping empty sections and the
 * character limit. To add a format, write its `extract` and list it in registry.ts.
 */
import { MAX_SOURCE_CHARACTERS, noText, textTooLong } from './limits'
import type { SourceKind, SourceSection } from './types'
import type { XmlTextRun } from './xml'

/** The file being read, opened once by `extractSource`. */
export interface SourceFile {
  /** Where it is; read in place, never copied. */
  path: string
  /** Its size when opened, at most `MAX_SOURCE_BYTES`. */
  size: number
  /** All of its bytes (at most `size`), from the handle `extractSource` opened. */
  readAll(): Promise<Uint8Array>
}

export interface SourceFormat {
  kind: SourceKind
  /** Lower-case, with the dot. */
  extensions: readonly string[]
  /** Turns the file into sections in file order. Text needn't be cleaned; empty sections are dropped afterwards. */
  extract(file: SourceFile, budget: TextBudget): Promise<SourceSection[]>
}

/** How much longer than its text a run can be as written: the longest reference, `&#x10FFFF;`, is 10 characters for 2. */
const MAX_RAW_PER_CHAR = 10

/**
 * Stops a format once it has produced far more text than the character limit, so a hostile file can't make it build
 * huge strings. The exact limit is checked on the cleaned sections; this guard counts only non-whitespace characters
 * and is a multiple of the limit, so text that shrinks when cleaned is never refused early. A second guard bounds all
 * text kept, whitespace included; a run of only whitespace is kept as its first character, so whitespace can't make
 * a file too long, and a file that passes that guard with nothing but whitespace has no text rather than too much.
 */
export class TextBudget {
  private nonSpace = 0
  private total = 0
  constructor(
    readonly limit = MAX_SOURCE_CHARACTERS * 4,
    readonly maxTotal = 8_000_000
  ) {}

  /**
   * Checks a run of text before it is decoded. True to decode and `add` it; false for a run of only whitespace too
   * long to keep (the caller keeps one space instead). Throws the too-long error for any other run too long to fit.
   */
  admit(run: { length: number; isBlank(): boolean }): boolean {
    if (run.length <= MAX_RAW_PER_CHAR * (this.limit - this.nonSpace) + 1024) return true
    if (run.isBlank()) return false
    throw textTooLong()
  }

  /**
   * Counts `text` and returns what to keep of it: all of it, or for a run of only whitespace its first character.
   * Throws the too-long error past either guard (the no-text error if nothing but whitespace was counted).
   */
  add(text: string): string {
    let nonSpace = 0
    for (let i = 0; i < text.length; i++) if (!isWhitespace(text.charCodeAt(i))) nonSpace++
    const kept = nonSpace || text.length <= 1 ? text : text[0]
    this.nonSpace += nonSpace
    this.total += kept.length
    if (this.nonSpace > this.limit) throw textTooLong()
    if (this.total > this.maxTotal) throw this.nonSpace ? textTooLong() : noText()
    return kept
  }
}

/** A run's text for keeping: checked against `budget` before it is decoded, then counted. A blank run too long to keep is one space. */
export function takeText(run: XmlTextRun, budget: TextBudget): string {
  if (!budget.admit(run)) return budget.add(' ')
  return budget.add(run.value())
}

/** What `String.prototype.trim` removes (byte-order marks included), as a character code test. */
export function isWhitespace(c: number): boolean {
  return (
    (c >= 0x09 && c <= 0x0d) ||
    c === 0x20 ||
    c === 0xa0 ||
    c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000 ||
    c === 0xfeff
  )
}

/** True if `text` is empty or only whitespace (byte-order marks included). */
export const isBlank = (text: string): boolean => text.trim() === ''

/** Labels for sections not named by the file. */
export const WHOLE_FILE = 'Whole file'
export const BEFORE_FIRST_HEADING = 'Before the first heading'
/** Longest label kept from a heading; longer ones are cut with an ellipsis (the full heading stays in the text). */
export const MAX_LABEL_LENGTH = 120

/** A heading's text as a section label: whitespace collapsed, cut to `MAX_LABEL_LENGTH`. */
export function headingLabel(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_LABEL_LENGTH ? `${flat.slice(0, MAX_LABEL_LENGTH - 1).trimEnd()}…` : flat
}

/** A line of a document, starting a new section when it has a `heading` label. */
export interface Block {
  text: string
  heading?: string
}

/**
 * Groups blocks into sections at headings. Each section's text holds its heading's block and those up to the next
 * heading, one per line. Blocks before the first heading form their own section; with no heading at all, the file
 * is one section.
 */
export function sectionsAtHeadings(blocks: readonly Block[]): SourceSection[] {
  const anyHeading = blocks.some((b) => b.heading)
  const sections: SourceSection[] = []
  let label = anyHeading ? BEFORE_FIRST_HEADING : WHOLE_FILE
  let lines: string[] = []
  const flush = (): void => {
    sections.push({ label, text: lines.join('\n') })
    lines = []
  }
  for (const b of blocks) {
    if (b.heading) {
      flush()
      label = b.heading
    }
    lines.push(b.text)
  }
  flush()
  return sections
}

/** Control characters other than tab and line feed (after line endings are normalised). */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\ufeff]/g

/**
 * Normalises a section's text: CR LF and CR become LF, control characters other than tab and byte-order marks go, trailing spaces on each
 * line go, and blank lines at either end go. Linear in the text.
 */
export function cleanText(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').replace(CONTROL, '').split('\n')
  let start = 0
  let end = lines.length
  const blank = (s: string): boolean => s.trim() === ''
  while (start < end && blank(lines[start])) start++
  while (end > start && blank(lines[end - 1])) end--
  return lines
    .slice(start, end)
    .map((l) => l.trimEnd())
    .join('\n')
}
