/**
 * Reading a user's own file for Write cards' From notes (R-043), as both sides of IPC see it. The main process reads
 * the file (src/main/import/sources); the renderer only ever gets what is here: never a path.
 */

/** The formats that can be read and the limits stated next to From file… (sources:formats). */
export interface SourceFormats {
  /** Lower-case extensions with the dot, e.g. ".md". */
  extensions: string[]
  /** Largest file read, in bytes. */
  maxBytes: number
  /** Most characters of text one file may hold. */
  maxCharacters: number
}

/** One labelled part of a read file. */
export interface PickedSourceSection {
  label: string
  text: string
}

/** A file chosen and read with sources:open: its name (no folder), kind and sections. Held only in memory. */
export interface PickedSource {
  name: string
  kind: string
  sections: PickedSourceSection[]
  characters: number
}

/** How each extension is named to the user, in the order the limits sentence lists them. */
const TYPE_NAMES: readonly [string, string][] = [
  ['.pdf', 'PDF'],
  ['.docx', 'Word'],
  ['.pptx', 'slides'],
  ['.txt', 'text'],
  ['.md', 'Markdown']
]

/** "a, b or c". */
const orList = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}` : (items[0] ?? ''))

const MB = 1024 * 1024
const count = (n: number): string => n.toLocaleString('en-US')

/**
 * The sentence next to From file… (R-043): "PDF, Word, slides, text or Markdown, up to 20 MB and 20,000 characters of
 * text." Only the readable types are named, in a fixed order; an extension without a name here is shown as itself.
 * The per-file character limit is also the most one Generate run takes, so no separate run limit is stated.
 */
export function sourceLimitsText(formats: SourceFormats): string {
  const known = TYPE_NAMES.filter(([ext]) => formats.extensions.includes(ext)).map(([, name]) => name)
  const other = formats.extensions.filter((ext) => !TYPE_NAMES.some(([e]) => e === ext))
  const types = orList([...known, ...other])
  return `${types}, up to ${+(formats.maxBytes / MB).toFixed(1)} MB and ${count(formats.maxCharacters)} characters of text.`
}

/** The text Use selected puts in the Notes box: the sections' text in the given order, a blank line between. */
export const joinSections = (sections: readonly PickedSourceSection[]): string => sections.map((s) => s.text).join('\n\n')

/** The message when the ticked sections are over the run limit. */
export const sectionsTooLongMessage = (length: number, limit: number): string =>
  `Too much for one run: ${count(length)} of ${count(limit)} characters. Untick some sections.`
