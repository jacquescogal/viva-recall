import Papa from 'papaparse'

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
export const MAX_IMPORT_ROWS = 5000

/** A problem with the file itself; the message is shown to the user as-is. */
export class ImportFileError extends Error {}

/** Metadata from the `#key:value` lines at the top of an Anki "Notes in Plain Text" export. Columns are 0-based. */
export interface AnkiHeaders {
  html?: boolean
  columns?: string[]
  notetypeCol?: number
  deckCol?: number
  tagsCol?: number
  guidCol?: number
}

export interface ParsedRow {
  /** 1-based line in the file where the row starts. */
  line: number
  fields: string[]
}

export interface ParsedFile {
  rows: ParsedRow[]
  delimiter: string
  /** Null when the file has no Anki header lines. */
  anki: AnkiHeaders | null
}

const SEPARATOR_NAMES: Record<string, string> = {
  tab: '\t',
  comma: ',',
  semicolon: ';',
  pipe: '|',
  space: ' ',
  colon: ':'
}

// Ties go to the earlier candidate. Tab first: Anki exports are tab-separated and their answers
// often contain commas, which would otherwise tie with tab.
const GUESS_ORDER = ['\t', ',', ';']

const HEADER_LINE = /^#([a-z][a-z ]{0,30}):(.*)$/i

function separatorOf(value: string): string | undefined {
  const v = value.trim()
  if (SEPARATOR_NAMES[v.toLowerCase()]) return SEPARATOR_NAMES[v.toLowerCase()]
  if (value.length === 1) return value
  return undefined
}

function columnIndex(value: string): number | undefined {
  const n = Number(value.trim())
  return Number.isInteger(n) && n >= 1 ? n - 1 : undefined
}

/** Splits a file into rows of fields, reading any Anki header lines first. */
export function parseDelimited(input: string): ParsedFile {
  if (Buffer.byteLength(input, 'utf8') > MAX_IMPORT_BYTES) {
    throw new ImportFileError('This file is larger than 5 MB. Split it and import each part.')
  }
  const text = input.replace(/^\uFEFF/, '')

  // Consume `#key:value` lines at the very top.
  const raw: Record<string, string> = {}
  let offset = 0
  let headerLines = 0
  while (offset < text.length) {
    const end = text.indexOf('\n', offset)
    const line = text.slice(offset, end === -1 ? text.length : end).replace(/\r$/, '')
    const m = HEADER_LINE.exec(line)
    if (!m) break
    raw[m[1].trim().toLowerCase()] = m[2]
    headerLines++
    offset = end === -1 ? text.length : end + 1
  }
  const body = text.slice(offset)

  let delimiter: string | undefined
  let anki: AnkiHeaders | null = null
  if (headerLines > 0) {
    anki = {}
    if (raw.separator !== undefined) delimiter = separatorOf(raw.separator)
    if (raw.html !== undefined) anki.html = raw.html.trim().toLowerCase() === 'true'
    anki.notetypeCol = raw['notetype column'] !== undefined ? columnIndex(raw['notetype column']) : undefined
    anki.deckCol = raw['deck column'] !== undefined ? columnIndex(raw['deck column']) : undefined
    anki.tagsCol = raw['tags column'] !== undefined ? columnIndex(raw['tags column']) : undefined
    anki.guidCol = raw['guid column'] !== undefined ? columnIndex(raw['guid column']) : undefined
    if (raw.columns !== undefined) anki.columns = raw.columns.split(delimiter ?? '\t').map((c) => c.trim())
  }

  const rows: ParsedRow[] = []
  let cursor = 0
  let line = headerLines + 1
  const used = delimiter ?? guessDelimiter(body)
  Papa.parse<string[]>(body, {
    delimiter: used,
    header: false,
    skipEmptyLines: false,
    // meta.cursor is the offset just past the row, including its line break.
    step: (r) => {
      const fields = r.data
      if (!(fields.length === 1 && fields[0].trim() === '')) rows.push({ line, fields })
      for (let i = cursor; i < r.meta.cursor; i++) if (body[i] === '\n') line++
      cursor = r.meta.cursor
    }
  })

  return { rows, delimiter: used, anki }
}

/**
 * Picks the candidate that splits the first rows into the most consistent number of fields (at least 2).
 * Papaparse has its own guess, but it breaks ties towards the last candidate and counts blank rows.
 */
export function guessDelimiter(body: string): string {
  let best = { delimiter: ',', share: 0 }
  for (const d of GUESS_ORDER) {
    const rows = Papa.parse<string[]>(body, { delimiter: d, preview: 50, skipEmptyLines: 'greedy' }).data
    if (!rows.length) continue
    const counts = new Map<number, number>()
    for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1)
    const [fields, n] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
    const share = n / rows.length
    if (fields >= 2 && share > best.share) best = { delimiter: d, share }
  }
  return best.delimiter
}
