/**
 * Cloze passages, shared by the main process (CardService, importers) and the renderer (editors, card display).
 *
 * A passage marks gaps as `{{cN::text}}` or `{{cN::text::hint}}`, N a gap number from 1 to CLOZE_MAX_GAP_NUMBER. A
 * number may appear in several gaps; each distinct number makes one card (its note ordinal is the number). Text and
 * hint are trimmed and an empty hint is no hint. A gap's text can't contain `}}`; the first `::` inside a gap
 * separates its text from its hint. Anything that does not open a gap (a stray `{{` or `}}`) is ordinary text.
 * Numbers are read as decimal, so `{{c01::x}}` is gap c1. A card's answer is its number's hidden texts in passage
 * order, joined by "; " when the number repeats.
 *
 * API: `parseCloze` (gaps or readable errors), `clozeCard` (one number's question and answer), `clozeCards` (every
 * number's), `clozePassage` (every gap filled in, for display), `replaceHiddenTexts` (every hidden text
 * replaced in order). All but `parseCloze` and `replaceHiddenTexts` throw on an invalid passage.
 */

/** Most distinct gap numbers one passage may use. */
export const CLOZE_MAX_NUMBERS = 20
/** Highest gap number. */
export const CLOZE_MAX_GAP_NUMBER = 999
/** What a hidden gap without a hint shows in a question. */
export const CLOZE_GAP = '[…]'

/** One gap of a passage. `start`/`end` are offsets into the parsed text (end exclusive), braces included. */
export interface ClozeGap {
  n: number
  text: string
  hint: string | null
  start: number
  end: number
}

/** Gaps in passage order and the distinct numbers ascending, or readable errors (each problem once). */
export type ClozeParse = { ok: true; gaps: ClozeGap[]; numbers: number[] } | { ok: false; errors: string[] }

/** One gap number's card text. */
export interface ClozeCardText {
  question: string
  answer: string
}

const OPEN = /\{\{c(\d+)::/g

export function parseCloze(text: string): ClozeParse {
  const errors = new Set<string>()
  const gaps: ClozeGap[] = []
  let pos = 0
  for (;;) {
    OPEN.lastIndex = pos
    const open = OPEN.exec(text)
    if (!open) break
    const bodyStart = open.index + open[0].length
    const close = text.indexOf('}}', bodyStart)
    OPEN.lastIndex = bodyStart
    const inner = OPEN.exec(text)
    if (close === -1) {
      errors.add(`A gap is not closed: “${excerpt(text, open.index)}” needs “}}”`)
      break
    }
    if (inner && inner.index < close) {
      errors.add(`A gap is inside another gap: “${excerpt(text, open.index)}”`)
      // Skip past the outer gap's end so its inner gap isn't reported again.
      pos = close + 2
      continue
    }
    const end = close + 2
    pos = end
    const n = Number(open[1])
    if (n < 1 || n > CLOZE_MAX_GAP_NUMBER) {
      errors.add(`Gap numbers run from c1 to c${CLOZE_MAX_GAP_NUMBER} (found c${open[1]})`)
      continue
    }
    const body = text.slice(bodyStart, close)
    const sep = body.indexOf('::')
    const gapText = (sep === -1 ? body : body.slice(0, sep)).trim()
    const hint = sep === -1 ? '' : body.slice(sep + 2).trim()
    if (!gapText) {
      errors.add(`Gap c${n} is empty: write the hidden text after “c${n}::”`)
      continue
    }
    gaps.push({ n, text: gapText, hint: hint || null, start: open.index, end })
  }
  const numbers = [...new Set(gaps.map((g) => g.n))].sort((a, b) => a - b)
  if (!errors.size && !gaps.length) errors.add('The passage has no gaps: mark one as {{c1::text}}')
  if (numbers.length > CLOZE_MAX_NUMBERS) errors.add(`A passage can have at most ${CLOZE_MAX_NUMBERS} gap numbers (this one has ${numbers.length})`)
  return errors.size ? { ok: false, errors: [...errors] } : { ok: true, gaps, numbers }
}

/** The passage with each gap replaced by `fill(gap)`. */
function render(text: string, gaps: ClozeGap[], fill: (g: ClozeGap) => string): string {
  let out = ''
  let pos = 0
  for (const g of gaps) {
    out += text.slice(pos, g.start) + fill(g)
    pos = g.end
  }
  return out + text.slice(pos)
}

function parsed(text: string): { gaps: ClozeGap[]; numbers: number[] } {
  const p = parseCloze(text)
  if (!p.ok) throw new Error(p.errors.join('; '))
  return p
}

function cardFor(text: string, gaps: ClozeGap[], n: number): ClozeCardText {
  return {
    question: render(text, gaps, (g) => (g.n === n ? (g.hint ? `[${g.hint}]` : CLOZE_GAP) : g.text)),
    answer: gaps
      .filter((g) => g.n === n)
      .map((g) => g.text)
      .join('; ')
  }
}

/**
 * Gap number `n`'s card: the question shows its gaps as `[…]` (or `[hint]`) with every other gap filled in; the
 * answer is its hidden text, several gaps joined by "; " in passage order. Throws on an invalid passage or a number
 * the passage lacks.
 */
export function clozeCard(text: string, n: number): ClozeCardText {
  const { gaps, numbers } = parsed(text)
  if (!numbers.includes(n)) throw new Error(`The passage has no gap c${n}`)
  return cardFor(text, gaps, n)
}

/** Every gap number's card, ascending by number (`ord` = the number). Throws on an invalid passage. */
export function clozeCards(text: string): (ClozeCardText & { ord: number })[] {
  const { gaps, numbers } = parsed(text)
  return numbers.map((n) => ({ ord: n, ...cardFor(text, gaps, n) }))
}

/** The passage with every gap filled in, for display. Throws on an invalid passage. */
export function clozePassage(text: string): string {
  return render(text, parsed(text).gaps, (g) => g.text)
}

/**
 * The passage with its hidden spans' texts replaced, in passage order, by `texts` (each trimmed); every gap keeps its
 * number and hint, and the text around the gaps is kept. Null when the passage is invalid, `texts` doesn't have exactly
 * one text per hidden span, or a text is blank or would open or close a gap (contains "{{c…::", "::" or "}}").
 */
export function replaceHiddenTexts(passage: string, texts: readonly string[]): string | null {
  const p = parseCloze(passage)
  if (!p.ok || texts.length !== p.gaps.length) return null
  const values = texts.map((t) => t.trim())
  if (values.some((v) => !v || v.includes('}}') || v.includes('::') || /\{\{c\d+::/.test(v))) return null
  let i = 0
  const out = render(passage, p.gaps, (g) => `{{c${g.n}::${values[i++]}${g.hint ? `::${g.hint}` : ''}}}`)
  const check = parseCloze(out)
  return check.ok && check.gaps.map((g) => g.text).join('\u0000') === values.join('\u0000') ? out : null
}

/** A short piece of the passage from `at`, for error messages. */
function excerpt(text: string, at: number): string {
  const s = text.slice(at, at + 30)
  return at + 30 < text.length ? `${s}…` : s
}
