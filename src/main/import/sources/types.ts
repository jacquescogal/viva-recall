/**
 * Shared types for reading a user's own file (a "source") into plain text for writing cards (R-043). Used on both
 * sides of the source reader process: `readSource` (main process) and `sourceReader` (the child).
 */

/** The formats a source can be in. */
export type SourceKind = 'txt' | 'md' | 'docx' | 'pptx' | 'pdf'

/** One part of a source: a heading's section, a slide, a page, or the whole file. */
export interface SourceSection {
  /** Where this text is: a heading's text, "Slide 3", "Page 2", "Whole file" or "Before the first heading". */
  label: string
  /** The section's text: plain lines separated by "\n", never empty. */
  text: string
}

export interface SourceText {
  kind: SourceKind
  /** In file order; at least one. */
  sections: SourceSection[]
  /** Characters (Unicode code points) of all section text together; at most `MAX_SOURCE_CHARACTERS`. */
  characters: number
}

export type SourceErrorCode =
  /** Not one of the supported file types. */
  | 'unsupported_type'
  /** Missing, not a regular file, or unreadable. */
  | 'io'
  /** The file, or what it unpacks to, is over a size limit. */
  | 'too_large'
  /** Its text is over the character limit. */
  | 'too_long'
  /** A .txt or .md file that isn't UTF-8/UTF-16 text, or is binary. */
  | 'not_text'
  /** No text could be found in it. */
  | 'no_text'
  /** Not a valid file of its type. */
  | 'damaged'
  /** A valid file using a feature that is never read (a DTD, encryption or a password, an unknown compression method). */
  | 'unsupported'
  /** The reader ran out of time and was stopped. */
  | 'timeout'
  /** The read was cancelled through its signal. */
  | 'cancelled'
  /** The reader stopped without answering. */
  | 'failed'

export const SOURCE_ERROR_CODES: readonly SourceErrorCode[] = [
  'unsupported_type',
  'io',
  'too_large',
  'too_long',
  'not_text',
  'no_text',
  'damaged',
  'unsupported',
  'timeout',
  'cancelled',
  'failed'
]

/** A refusal to read a source. `message` is written for the user and names the limit hit, if any. */
export class SourceError extends Error {
  readonly code: SourceErrorCode
  constructor(code: SourceErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'SourceError'
    this.code = code
  }
}

/** Number of Unicode code points in `text`: how the character limit counts. */
export function countCharacters(text: string): number {
  let n = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    // A high surrogate followed by a low one is one character.
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const d = text.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) i++
    }
    n++
  }
  return n
}
