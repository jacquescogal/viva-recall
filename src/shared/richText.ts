/**
 * Card rich text, shared by the main process (marker/generator prompts, media, package import) and the renderer
 * (card display, editors, lists). The stored source text is the truth; this module only reads it.
 *
 * Syntax (everything else, including `<tag>`, is literal text; raw HTML is never parsed):
 * - Blocks. Blank lines separate paragraphs (several count as one); a single newline is a line break. A line
 *   starting with `- ` is a bulleted list item and one starting with `N. ` a numbered one (one line per item, no
 *   nesting, leading spaces ignored); a numbered list starts only at `1. ` (later items may have any number).
 *   A line of 3+ backticks (plus an optional language word) opens a code block closed by the next line of exactly
 *   as many backticks; an unclosed fence is ordinary text.
 * - `**bold**`, `*italic*` / `_italic_`. A marker opens only before a word and closes only after one, never inside a
 *   word, for `*` and `_` alike (so `2*3*4` and `snake_case` stay text). Nesting is capped at RICH_MAX_NESTING.
 * - `` `code` ``: a run of k backticks closes at the next run of exactly k; the content is literal.
 * - `$inline$` and `$$display$$` maths: an opening `$` is followed by a non-space, a closing `$` follows a non-space
 *   and is not followed by a digit (so `$5 and $10` is text). An unpaired `$`/`$$` is text. The source is kept raw.
 * - A backslash before ASCII punctuation makes it literal (`\$ \* \_ \\`); before anything else it is literal itself.
 *   Inside code and maths backslashes are kept as written.
 * - `![alt](media:<hash>)` is an image: the hash is a SHA-256 as 64 lowercase hex digits; the alt is one line with
 *   no unescaped `[`/`]`. Anything else (a short or uppercase hash) is text. Build references with `mediaRef`.
 *
 * Cloze gaps (`{{cN::…}}`) hold no markers, so they pass through as text. To format the text between or inside gaps,
 * parse each fragment with `parseInline`.
 *
 * The parser is total (it never throws; unpaired markers fall back to text) and linear in the input length.
 *
 * API: `parse` (blocks), `parseInline` (one fragment), `toPlainText`/`plainTextOf` (lists, snippets, search),
 * `toModelText` (what the models see), `mediaRefs` (hashes referenced), `mediaRef`, `isMediaHash`, `MEDIA_REF`.
 */

// ---------------------------------------------------------------------------------------------------------------
// Tree types

/** Literal text: escapes already removed, never contains a newline from the source (that is a `break`). */
export interface RichTextNode {
  type: 'text'
  text: string
}
/** A line break inside a paragraph (a single newline in the source). */
export interface RichBreakNode {
  type: 'break'
}
/** `**…**`. */
export interface RichStrongNode {
  type: 'strong'
  children: RichInline[]
}
/** `*…*` or `_…_`. */
export interface RichEmNode {
  type: 'em'
  children: RichInline[]
}
/** `` `…` ``: literal content, a newline in it read as a space, one padding space each side trimmed. */
export interface RichCodeNode {
  type: 'code'
  text: string
}
/** `$…$` (display false) or `$$…$$` (display true, source trimmed). `tex` is the raw source between the dollars. */
export interface RichMathNode {
  type: 'math'
  tex: string
  display: boolean
}
/** `![alt](media:<hash>)`: `alt` with escapes removed (may be empty), `hash` 64 lowercase hex digits. */
export interface RichImageNode {
  type: 'image'
  alt: string
  hash: string
}
/** Inline content. Adjacent text is always merged into one text node; empty text nodes never appear. */
export type RichInline = RichTextNode | RichBreakNode | RichStrongNode | RichEmNode | RichCodeNode | RichMathNode | RichImageNode

/** A paragraph: consecutive non-blank lines, joined by `break` nodes. */
export interface RichParagraph {
  type: 'paragraph'
  children: RichInline[]
}
/** Consecutive `- ` (ordered false) or `N. ` (ordered true, numbered from `start`) lines; one inline run per item. */
export interface RichList {
  type: 'list'
  ordered: boolean
  /** The first item's number: always 1, since a numbered list only starts at `1. `. */
  start: number
  items: RichInline[][]
}
/** A fenced code block: `lang` is the fence's first info word ('' if none), `text` its lines joined by '\n'. */
export interface RichCodeBlock {
  type: 'code_block'
  lang: string
  text: string
}
/** A block of a parsed text, in source order. */
export type RichBlock = RichParagraph | RichList | RichCodeBlock

/** Deepest bold/italic nesting; markers that would nest deeper stay literal text. */
export const RICH_MAX_NESTING = 32

// ---------------------------------------------------------------------------------------------------------------
// Media references

/**
 * The shape of one image reference (not global, so it has no `lastIndex` state): group 1 the raw alt, group 2 the
 * hash. For checking or highlighting a single reference only. It is purely textual, so it also matches text the
 * parser does not read as an image: after an escaped `\!`, inside inline code or a code block, or inside maths. To
 * find the media a text actually references (for example to keep or sweep stored images), use `mediaRefs`.
 */
export const MEDIA_REF = /!\[((?:[^[\]\\\n\r]|\\[^\n\r])*)\]\(media:([0-9a-f]{64})\)/

const HASH = /^[0-9a-f]{64}$/

/** Whether `hash` is a valid media hash: a SHA-256 written as 64 lowercase hex digits. */
export function isMediaHash(hash: string): boolean {
  return HASH.test(hash)
}

/**
 * The source text referencing image `hash` with `alt` text: `![alt](media:<hash>)`. Backslashes and brackets in the
 * alt are escaped and line breaks become spaces, so `parse` reads the alt back exactly (bar the line breaks).
 * Throws if `hash` is not a valid media hash.
 */
export function mediaRef(hash: string, alt = ''): string {
  if (!isMediaHash(hash)) throw new Error(`Not a media hash: ${hash}`)
  const safeAlt = alt.replace(/[\r\n]+/g, ' ').replace(/[\\[\]]/g, (c) => `\\${c}`)
  return `![${safeAlt}](media:${hash})`
}

// ---------------------------------------------------------------------------------------------------------------
// Character classes

const ASCII_PUNCT = /[!-/:-@[-`{-~]/
const WS = /\s/
const PUNCT = /[\p{P}\p{S}]/u

const isAsciiPunct = (c: string): boolean => c.length === 1 && ASCII_PUNCT.test(c)
/** Outside the range (undefined) counts as whitespace, as at the start or end of a line. */
const isWs = (c: string | undefined): boolean => c === undefined || WS.test(c)
const isPunct = (c: string | undefined): boolean => c !== undefined && PUNCT.test(c)
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9'
const isHex = (c: string): boolean => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')

const isHigh = (c: string | undefined): boolean => c !== undefined && c >= '\uD800' && c <= '\uDBFF'
const isLow = (c: string | undefined): boolean => c !== undefined && c >= '\uDC00' && c <= '\uDFFF'
/** The code point ending just before `i` (a surrogate pair kept whole), or undefined at `from`. */
function charBefore(s: string, i: number, from: number): string | undefined {
  if (i <= from) return undefined
  return isLow(s[i - 1]) && i - 2 >= from && isHigh(s[i - 2]) ? s.slice(i - 2, i) : s[i - 1]
}
/** The code point starting at `j` (a surrogate pair kept whole), or undefined at `to`. */
function charAt(s: string, j: number, to: number): string | undefined {
  if (j >= to) return undefined
  return isHigh(s[j]) && j + 1 < to && isLow(s[j + 1]) ? s.slice(j, j + 2) : s[j]
}

/** Image spans found while parsing, as source offsets (end exclusive), for `toModelText`. */
interface ImageSpan {
  start: number
  end: number
  alt: string
}

// ---------------------------------------------------------------------------------------------------------------
// Inline parsing

/** A node of the inline working list: finished content, or a delimiter run (literal text until matched). */
interface LNode {
  prev: LNode | null
  next: LNode | null
  inline: RichInline | null
  delim: Delim | null
  /**
   * Bold/italic nesting depth of `inline` (0 for leaves and text). Also set to RICH_MAX_NESTING on a delimiter's
   * node when a match there hit the nesting cap: the node then marks a span already known to be too deep, so an
   * enclosing match stops at it (it is not a nesting depth of its own content).
   */
  depth: number
}

/** A `*` or `_` run on the delimiter stack. `id` grows in source order. */
interface Delim {
  id: number
  node: LNode
  ch: '*' | '_'
  count: number
  orig: number
  canOpen: boolean
  canClose: boolean
  prev: Delim | null
  next: Delim | null
  removed: boolean
}

function pushText(out: RichInline[], text: string): void {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.type === 'text') last.text += text
  else out.push({ type: 'text', text })
}

/** Reads `s` from `from` to `to` (exclusive) as inline content. */
function parseInlineRange(s: string, from: number, to: number, images: ImageSpan[] | null): RichInline[] {
  let head = null as LNode | null
  let tail = null as LNode | null
  let firstDelim = null as Delim | null
  let lastDelim = null as Delim | null
  let delimId = 0
  let pending = ''

  const append = (node: LNode): void => {
    node.prev = tail
    node.next = null
    if (tail) tail.next = node
    else head = node
    tail = node
  }
  const flush = (): void => {
    if (!pending) return
    append({ prev: null, next: null, inline: { type: 'text', text: pending }, delim: null, depth: 0 })
    pending = ''
  }
  const emit = (inline: RichInline): void => {
    flush()
    append({ prev: null, next: null, inline, delim: null, depth: 0 })
  }

  // Lazily built lookups for backtick runs and dollars.
  let runs: Map<number, number[]> | null = null
  const runPtr = new Map<number, number>()
  const closingRun = (k: number, after: number): number => {
    if (!runs) {
      runs = new Map()
      let j = from
      while (j < to) {
        if (s[j] !== '`') {
          j++
          continue
        }
        const start = j
        while (j < to && s[j] === '`') j++
        const len = j - start
        const list = runs.get(len)
        if (list) list.push(start)
        else runs.set(len, [start])
      }
    }
    const list = runs.get(k)
    if (!list) return -1
    let p = runPtr.get(k) ?? 0
    while (p < list.length && list[p] < after) p++
    runPtr.set(k, p)
    return p < list.length ? list[p] : -1
  }

  let nextCloser: Int32Array | null = null
  let nextDouble: Int32Array | null = null
  const buildDollars = (): void => {
    const n = to - from
    const escaped = new Uint8Array(n + 1)
    for (let j = from + 1; j < to; j++) escaped[j - from] = s[j - 1] === '\\' && !escaped[j - 1 - from] ? 1 : 0
    nextCloser = new Int32Array(n + 2).fill(-1)
    nextDouble = new Int32Array(n + 2).fill(-1)
    for (let j = to - 1; j >= from; j--) {
      const k = j - from
      nextCloser[k] = nextCloser[k + 1]
      nextDouble[k] = nextDouble[k + 1]
      if (s[j] !== '$' || escaped[k]) continue
      if (j > from && !isWs(s[j - 1]) && !(j + 1 < to && isDigit(s[j + 1]))) nextCloser[k] = j
      if (j + 1 < to && s[j + 1] === '$') nextDouble[k] = j
    }
  }
  const lookup = (table: Int32Array, at: number): number => (at >= to ? -1 : table[at - from])

  let i = from
  while (i < to) {
    const c = s[i]
    if (c === '\\') {
      if (i + 1 < to && isAsciiPunct(s[i + 1])) {
        pending += s[i + 1]
        i += 2
      } else {
        pending += c
        i++
      }
      continue
    }
    if (c === '\n' || (c === '\r' && s[i + 1] === '\n' && i + 1 < to)) {
      emit({ type: 'break' })
      i += c === '\n' ? 1 : 2
      continue
    }
    if (c === '`') {
      let j = i
      while (j < to && s[j] === '`') j++
      const k = j - i
      const close = closingRun(k, j)
      if (close === -1) {
        pending += s.slice(i, j)
        i = j
        continue
      }
      let text = s.slice(j, close).replace(/\r?\n/g, ' ')
      if (text.length >= 2 && text[0] === ' ' && text[text.length - 1] === ' ' && text.trim()) text = text.slice(1, -1)
      emit({ type: 'code', text })
      i = close + k
      continue
    }
    if (c === '$') {
      if (!nextCloser) buildDollars()
      if (i + 1 < to && s[i + 1] === '$') {
        const close = lookup(nextDouble!, i + 2)
        const tex = close === -1 ? '' : s.slice(i + 2, close).trim()
        if (!tex) {
          // Not display maths: the first '$' is text and the second may still open inline maths ('$$x$').
          pending += '$'
          i += 1
          continue
        }
        emit({ type: 'math', tex, display: true })
        i = close + 2
        continue
      }
      if (i + 1 < to && !isWs(s[i + 1])) {
        const close = lookup(nextCloser!, i + 1)
        if (close !== -1) {
          emit({ type: 'math', tex: s.slice(i + 1, close), display: false })
          i = close + 1
          continue
        }
      }
      pending += c
      i++
      continue
    }
    if (c === '!' && i + 1 < to && s[i + 1] === '[') {
      const end = readImage(s, i, to)
      if (end) {
        emit({ type: 'image', alt: end.alt, hash: end.hash })
        images?.push({ start: i, end: end.end, alt: end.alt })
        i = end.end
        continue
      }
      pending += c
      i++
      continue
    }
    if (c === '*' || c === '_') {
      let j = i
      while (j < to && s[j] === c) j++
      // Whole code points, so an emoji (a surrogate pair) beside a run reads as the one symbol it is.
      const before = charBefore(s, i, from)
      const after = charAt(s, j, to)
      const left = !isWs(after) && (!isPunct(after) || isWs(before) || isPunct(before))
      const right = !isWs(before) && (!isPunct(before) || isWs(after) || isPunct(after))
      flush()
      const node: LNode = { prev: null, next: null, inline: null, delim: null, depth: 0 }
      const d: Delim = {
        id: delimId++,
        node,
        ch: c,
        count: j - i,
        orig: j - i,
        canOpen: left && (!right || isPunct(before)),
        canClose: right && (!left || isPunct(after)),
        prev: lastDelim,
        next: null,
        removed: false
      }
      node.delim = d
      append(node)
      if (lastDelim) lastDelim.next = d
      else firstDelim = d
      lastDelim = d
      i = j
      continue
    }
    pending += c
    i++
  }
  flush()

  // Emphasis: the delimiter-run algorithm, linear thanks to per-kind lower bounds on the opener search.
  const removeDelim = (d: Delim): void => {
    if (d.removed) return
    d.removed = true
    if (d.prev) d.prev.next = d.next
    else firstDelim = d.next
    if (d.next) d.next.prev = d.prev
    else lastDelim = d.prev
  }
  const removeBetween = (a: Delim, b: Delim): void => {
    let d = a.next
    while (d && d !== b) {
      const next: Delim | null = d.next
      removeDelim(d)
      d = next
    }
  }
  const unlink = (node: LNode): void => {
    if (node.prev) node.prev.next = node.next
    else head = node.next
    if (node.next) node.next.prev = node.prev
    else tail = node.prev
  }

  const bottoms = new Map<string, number>()
  let closer: Delim | null = firstDelim
  while (closer) {
    if (!closer.canClose) {
      closer = closer.next
      continue
    }
    const key = `${closer.ch}${closer.canOpen ? 1 : 0}${closer.orig % 3}`
    const bottom = bottoms.get(key) ?? -1
    let opener: Delim | null = closer.prev
    let found = false
    while (opener && opener.id > bottom) {
      if (opener.ch === closer.ch && opener.canOpen) {
        const odd =
          (opener.canClose || closer.canOpen) &&
          (opener.orig + closer.orig) % 3 === 0 &&
          !(opener.orig % 3 === 0 && closer.orig % 3 === 0)
        if (!odd) {
          found = true
          break
        }
      }
      opener = opener.prev
    }
    if (!found || !opener) {
      bottoms.set(key, closer.prev ? closer.prev.id : -1)
      const next: Delim | null = closer.next
      if (!closer.canOpen) removeDelim(closer)
      closer = next
      continue
    }
    // Gather what lies between the two runs, stopping at the first node already at the nesting cap.
    const inner: LNode[] = []
    let depth = 0
    for (let n = opener.node.next; n && n !== closer.node; n = n.next) {
      inner.push(n)
      if (n.depth > depth) depth = n.depth
      if (depth >= RICH_MAX_NESTING) break
    }
    removeBetween(opener, closer)
    if (depth >= RICH_MAX_NESTING) {
      // Too deep: both runs stay literal text. The opener's text node is marked as at the cap, so an enclosing
      // match stops scanning there instead of walking this span again (which keeps failures linear overall).
      opener.node.depth = RICH_MAX_NESTING
      removeDelim(opener)
      const next: Delim | null = closer.next
      removeDelim(closer)
      closer = next
      continue
    }
    const use = opener.count >= 2 && closer.count >= 2 ? 2 : 1
    const children = toInlines(inner)
    const wrapped: LNode = {
      prev: opener.node,
      next: closer.node,
      inline: use === 2 ? { type: 'strong', children } : { type: 'em', children },
      delim: null,
      depth: depth + 1
    }
    opener.node.next = wrapped
    closer.node.prev = wrapped
    opener.count -= use
    closer.count -= use
    if (opener.count === 0) {
      unlink(opener.node)
      removeDelim(opener)
    }
    if (closer.count === 0) {
      unlink(closer.node)
      const next: Delim | null = closer.next
      removeDelim(closer)
      closer = next
    }
  }

  const all: LNode[] = []
  for (let n: LNode | null = head; n; n = n.next) all.push(n)
  return toInlines(all)
}

function toInlines(nodes: LNode[]): RichInline[] {
  const out: RichInline[] = []
  for (const n of nodes) {
    if (n.delim) pushText(out, n.delim.ch.repeat(n.delim.count))
    else if (n.inline?.type === 'text') pushText(out, n.inline.text)
    else if (n.inline) out.push(n.inline)
  }
  return out
}

/** An image reference starting at `at` (`![`), or null. */
function readImage(s: string, at: number, to: number): { end: number; alt: string; hash: string } | null {
  let j = at + 2
  let alt = ''
  while (j < to) {
    const c = s[j]
    if (c === '\\' && j + 1 < to && isAsciiPunct(s[j + 1])) {
      alt += s[j + 1]
      j += 2
      continue
    }
    if (c === '[' || c === ']' || c === '\n' || c === '\r') break
    alt += c
    j++
  }
  if (s[j] !== ']' || j >= to || !s.startsWith('(media:', j + 1)) return null
  const hashStart = j + 8
  const hashEnd = hashStart + 64
  if (hashEnd >= to || s[hashEnd] !== ')') return null
  for (let k = hashStart; k < hashEnd; k++) if (!isHex(s[k])) return null
  return { end: hashEnd + 1, alt, hash: s.slice(hashStart, hashEnd) }
}

// ---------------------------------------------------------------------------------------------------------------
// Block parsing

interface Line {
  start: number
  /** End of the line's content, a trailing '\r' excluded. */
  end: number
  text: string
}

const BLANK = /^[ \t]*$/
const FENCE_OPEN = /^ {0,3}(`{3,})([^`]*)$/
const FENCE_CLOSE = /^ {0,3}(`{3,})[ \t]*$/
const BULLET = /^[ \t]*- /
const ORDERED = /^[ \t]*(\d{1,9})\. /

function splitLines(s: string): Line[] {
  const lines: Line[] = []
  let start = 0
  for (;;) {
    const nl = s.indexOf('\n', start)
    const stop = nl === -1 ? s.length : nl
    const end = stop > start && s[stop - 1] === '\r' ? stop - 1 : stop
    lines.push({ start, end, text: s.slice(start, end) })
    if (nl === -1) return lines
    start = nl + 1
  }
}

function parseBlocks(s: string, images: ImageSpan[] | null): RichBlock[] {
  const lines = splitLines(s)
  const n = lines.length

  // For each fence opener, the next closing fence line with the same backtick count (-1 if none).
  const fenceClose = new Int32Array(n).fill(-1)
  const closers = new Map<number, number>()
  for (let i = n - 1; i >= 0; i--) {
    const text = lines[i].text
    if (!text.includes('```')) continue
    const open = FENCE_OPEN.exec(text)
    if (open) fenceClose[i] = closers.get(open[1].length) ?? -1
    const close = FENCE_CLOSE.exec(text)
    if (close) closers.set(close[1].length, i)
  }

  const blocks: RichBlock[] = []
  let paraFirst = -1
  let paraLast = -1
  let list = null as RichList | null
  const flushPara = (): void => {
    if (paraFirst === -1) return
    blocks.push({ type: 'paragraph', children: parseInlineRange(s, lines[paraFirst].start, lines[paraLast].end, images) })
    paraFirst = -1
  }
  const flushList = (): void => {
    if (list) blocks.push(list)
    list = null
  }

  let i = 0
  while (i < n) {
    const line = lines[i]
    if (BLANK.test(line.text)) {
      flushPara()
      flushList()
      i++
      continue
    }
    const close = fenceClose[i]
    if (close !== -1) {
      flushPara()
      flushList()
      const info = FENCE_OPEN.exec(line.text)?.[2].trim() ?? ''
      const body: string[] = []
      for (let k = i + 1; k < close; k++) body.push(lines[k].text)
      blocks.push({ type: 'code_block', lang: info.split(/[ \t]+/)[0] ?? '', text: body.join('\n') })
      i = close + 1
      continue
    }
    const bullet = BULLET.exec(line.text)
    const ordered = bullet ? null : ORDERED.exec(line.text)
    const num = ordered ? Number(ordered[1]) : 0
    const current: RichList | null = list
    // A numbered list starts only at 1 (so a line like '1066. Battle of Hastings' stays text); later items continue it
    // whatever their number.
    if (bullet || (ordered && (num === 1 || current?.ordered === true))) {
      flushPara()
      const isOrdered = !bullet
      if (!current || current.ordered !== isOrdered) {
        flushList()
        list = { type: 'list', ordered: isOrdered, start: 1, items: [] }
      }
      const markerLen = (bullet ?? ordered)![0].length
      list!.items.push(parseInlineRange(s, line.start + markerLen, line.end, images))
      i++
      continue
    }
    flushList()
    if (paraFirst === -1) paraFirst = i
    paraLast = i
    i++
  }
  flushPara()
  flushList()
  return blocks
}

// ---------------------------------------------------------------------------------------------------------------
// Public API

/** `text` parsed into blocks. Never throws; text that is not formatting is kept as text. */
export function parse(text: string): RichBlock[] {
  const s = typeof text === 'string' ? text : ''
  try {
    return parseBlocks(s, null)
  } catch {
    // Not expected (the parser has no throwing paths); fall back to the source as text.
    return s ? [{ type: 'paragraph', children: [{ type: 'text', text: s }] }] : []
  }
}

/**
 * One inline fragment parsed (no blocks: a newline is a `break`, list and fence markers are text). For the text
 * between and inside cloze gaps. Never throws.
 */
export function parseInline(text: string): RichInline[] {
  const s = typeof text === 'string' ? text : ''
  try {
    return parseInlineRange(s, 0, s.length, null)
  } catch {
    return s ? [{ type: 'text', text: s }] : []
  }
}

/** Plain text of inline nodes: markers dropped, maths as its source, images as `[image: alt]` or `[image]`. */
export function plainTextOf(nodes: RichInline[]): string {
  let out = ''
  for (const n of nodes) {
    switch (n.type) {
      case 'text':
      case 'code':
        out += n.text
        break
      case 'break':
        out += '\n'
        break
      case 'strong':
      case 'em':
        out += plainTextOf(n.children)
        break
      case 'math':
        out += n.tex
        break
      case 'image': {
        const alt = n.alt.trim()
        out += alt ? `[image: ${alt}]` : '[image]'
        break
      }
    }
  }
  return out
}

/**
 * `text` as plain text, for list rows, snippets and search display: formatting markers and escapes dropped, maths as
 * its source, images as `[image: alt]` / `[image]`, list items keep `- ` / `N. `, blocks separated by a blank line.
 */
export function toPlainText(text: string): string {
  return parse(text)
    .map((b) => {
      if (b.type === 'paragraph') return plainTextOf(b.children)
      if (b.type === 'code_block') return b.text
      return b.items.map((item, k) => `${b.ordered ? `${b.start + k}. ` : '- '}${plainTextOf(item)}`).join('\n')
    })
    .join('\n\n')
}

function imageSpans(text: string): ImageSpan[] {
  const images: ImageSpan[] = []
  try {
    parseBlocks(text, images)
  } catch {
    return []
  }
  return images
}

/**
 * `text` as the marker, generator, appeal and repair models see it: the source unchanged except that each image
 * reference becomes `[Image: alt]`, or `[Image]` without alt. References inside code are left as written.
 */
export function toModelText(text: string): string {
  const s = typeof text === 'string' ? text : ''
  let out = ''
  let pos = 0
  for (const img of imageSpans(s)) {
    const alt = img.alt.trim()
    out += s.slice(pos, img.start) + (alt ? `[Image: ${alt}]` : '[Image]')
    pos = img.end
  }
  return out + s.slice(pos)
}

/** The media hashes `text` references as images, each once, in order of first appearance. */
export function mediaRefs(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const visit = (nodes: RichInline[]): void => {
    for (const n of nodes) {
      if (n.type === 'image' && !seen.has(n.hash)) {
        seen.add(n.hash)
        out.push(n.hash)
      } else if (n.type === 'strong' || n.type === 'em') visit(n.children)
    }
  }
  for (const b of parse(text)) {
    if (b.type === 'paragraph') visit(b.children)
    else if (b.type === 'list') b.items.forEach(visit)
  }
  return out
}

/**
 * Plain text as source text that reads back as exactly that text: backslashes, backticks, `*`, `_` and `$` are
 * backslash-escaped everywhere, `!` before `[`, and a list marker (`- `, `N. `) at the start of a line. Every other
 * character is kept, so `<tag>` stays literal as always. `toPlainText(escapeText(x)) === x` for any `x` without blank
 * or whitespace-only lines and without leading or trailing newlines (paragraph rules normalise those).
 */
export function escapeText(plain: string): string {
  return plain
    .replace(/[\\`*_$]|!(?=\[)/g, (c) => `\\${c}`)
    .replace(/^([ \t]*)-(?= )/gm, '$1\\-')
    .replace(/^([ \t]*\d{1,9})\.(?= )/gm, '$1\\.')
}
