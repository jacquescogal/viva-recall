/**
 * Inline-only formatting for agent-written chat text: `**bold**`, `*italic*` / `_italic_` and `` `code` ``.
 * Everything else (headings, lists, links, HTML) stays plain text. When in doubt, a marker is left
 * literal: a missed bold is harmless, a false italic hides characters. Markers never span a newline.
 */
export type Span =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'bold' | 'italic'; children: Span[] }

interface Allow {
  bold: boolean
  italic: boolean
}

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c)
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c)

/** Index of the closing backtick for a code span opening at `i`, or -1. */
function codeEnd(s: string, i: number): number {
  const j = s.indexOf('`', i + 1)
  return j > i + 1 ? j : -1
}

/**
 * Finds the closing `marker` at or after `from`, skipping over code spans, for which `ok` holds.
 * Returns -1 when there is none.
 */
function findCloser(s: string, from: number, marker: string, ok: (j: number) => boolean): number {
  for (let j = from; j < s.length; j++) {
    if (s[j] === '`') {
      const end = codeEnd(s, j)
      if (end !== -1) {
        j = end
        continue
      }
    }
    if (s.startsWith(marker, j) && ok(j)) return j
  }
  return -1
}

function push(out: Span[], span: Span) {
  const last = out[out.length - 1]
  if (span.kind === 'text' && last?.kind === 'text') last.text += span.text
  else if (span.kind !== 'text' || span.text) out.push(span)
}

function parseLine(s: string, allow: Allow): Span[] {
  const out: Span[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]

    if (c === '`') {
      const end = codeEnd(s, i)
      if (end !== -1) {
        push(out, { kind: 'code', text: s.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }

    if (allow.bold && s.startsWith('**', i) && !isSpace(s[i + 2])) {
      const end = findCloser(s, i + 2, '**', (j) => j > i + 2 && !isSpace(s[j - 1]) && s[j + 2] !== '*')
      if (end !== -1) {
        push(out, { kind: 'bold', children: parseLine(s.slice(i + 2, end), { bold: false, italic: allow.italic }) })
        i = end + 2
        continue
      }
    }

    if (allow.italic && c === '*' && s[i + 1] !== '*' && !isSpace(s[i + 1])) {
      const end = findCloser(s, i + 1, '*', (j) => j > i + 1 && !isSpace(s[j - 1]) && s[j + 1] !== '*' && s[j - 1] !== '*')
      if (end !== -1) {
        push(out, { kind: 'italic', children: parseLine(s.slice(i + 1, end), { bold: false, italic: false }) })
        i = end + 1
        continue
      }
    }

    if (allow.italic && c === '_' && !isWord(s[i - 1]) && !isSpace(s[i + 1])) {
      const end = findCloser(s, i + 1, '_', (j) => j > i + 1 && !isSpace(s[j - 1]) && !isWord(s[j + 1]))
      if (end !== -1) {
        push(out, { kind: 'italic', children: parseLine(s.slice(i + 1, end), { bold: false, italic: false }) })
        i = end + 1
        continue
      }
    }

    push(out, { kind: 'text', text: c })
    i++
  }
  return out
}

export function parseInline(text: string): Span[] {
  const out: Span[] = []
  text.split('\n').forEach((line, n) => {
    if (n > 0) push(out, { kind: 'text', text: '\n' })
    for (const span of parseLine(line, { bold: true, italic: true })) push(out, span)
  })
  return out
}
