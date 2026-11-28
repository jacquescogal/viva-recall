import { escapeText, mediaRef, toPlainText } from '@shared/richText'

// Auto-detection only trusts tags Anki and rich-text editors actually write, so `x<y and z>2` stays plain.
const HTML_TAG = /<\/?(a|b|i|u|s|br|hr|div|p|span|font|img|ul|ol|li|sub|sup|strong|em|code|pre|table|tr|td|th)\b[^>]*>/i
const NAMED: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export interface CleanedField {
  text: string
  /** An image was dropped; there is no media in a plain-text export. */
  mediaRemoved: boolean
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      // Surrogate code points would make a lone surrogate, not a character.
      const ok = Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      return ok ? String.fromCodePoint(code) : whole
    }
    return NAMED[e.toLowerCase()] ?? whole
  })
}

/**
 * Turns an imported field into plain text. Fields are treated as HTML when the file says so
 * (Anki `#html:true`) or the field contains a tag; plain fields are only trimmed, so a literal
 * `<` in a maths answer survives. The output is never rendered as HTML.
 */
export function cleanField(raw: string, html: boolean): CleanedField {
  let s = raw.replace(/\[sound:[^\]]*\]/gi, '').replace(/\r\n?/g, '\n')
  let mediaRemoved = false
  if (html || HTML_TAG.test(s)) {
    s = s.replace(/<img\b[^>]*>/gi, () => {
      mediaRemoved = true
      return ''
    })
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li)\s*>/gi, '\n')
      .replace(/<[a-z!/][^>]*>/gi, '')
    // HTML whitespace: runs of spaces are one space and line edges don't count.
    s = decodeEntities(s)
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
  }
  s = s.replace(/\n{3,}/g, '\n\n').trim()
  return { text: s, mediaRemoved }
}

/**
 * A cloze row (not supported): its notetype says so, or its question or answer has `{{c1::…}}` deletions. Checked
 * before cleaning.
 */
export function isCloze(rawQuestion: string, notetype?: string, rawAnswer = ''): boolean {
  return /cloze/i.test(notetype ?? '') || CLOZE_MARKUP.test(rawQuestion) || CLOZE_MARKUP.test(rawAnswer)
}
const CLOZE_MARKUP = /\{\{c\d+::/i

/**
 * A row whose note type also makes a reversed card: the reversed-card note type names, "… (and reversed card)" and
 * "… (optional reversed card)", case-insensitive. Words that merely contain "revers" ("Irreversible reactions") don't
 * count. The row still imports front to back; only its reverse card is skipped.
 */
export function makesReverseCard(notetype?: string): boolean {
  return /\(\s*(?:and|optional)\s+reversed\s+card\s*\)/i.test(notetype ?? '')
}

// ---------------------------------------------------------------------------------------------------------------
// Package fields: HTML to formatting source
//
// Package fields are untrusted: every scan below is linear in the field's length (each search for a closing
// delimiter remembers where it found one, or that there is none), and bold/italic nesting is at most two deep.

/** A package field converted to formatting source (see `src/shared/richText.ts`). */
export interface SourceField {
  /** Formatting source: never holds markup, always reads back through the parser as the converted text. */
  text: string
  /** `[sound:…]` references dropped. */
  sounds: number
  /** Image sources (entity-decoded, as written) that resolved to a stored image, in order. */
  images: string[]
  /** Image sources that did not resolve and were left out, in order. */
  imagesDropped: string[]
  /** Bold/italic (and, if needed, maths) were dropped because the parser would not read them back as written. */
  formattingDropped: boolean
}

type Mark = 'strong' | 'em'
type Item =
  | { t: 'text'; s: string }
  /** A hard line break (`<br>`). */
  | { t: 'nl' }
  /** A block boundary: a new line unless already at the start of one. */
  | { t: 'block' }
  /** A list item: a block boundary, then a `- ` line. */
  | { t: 'li' }
  | { t: 'open'; k: Mark }
  | { t: 'close'; k: Mark }
  | { t: 'math'; tex: string; display: boolean }
  | { t: 'img'; hash: string }

/** A tag at a `<` known to have a `>` after it: `[^>]*` then stops at that `>`, so a match costs its own length. */
const TAG_AT = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/iy
const COMMENT_OPEN = '<!--'
const SRC = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
const MARKS: Record<string, Mark> = { b: 'strong', strong: 'strong', i: 'em', em: 'em' }
const BLOCKS = new Set(['div', 'p', 'ul', 'ol', 'tr', 'table', 'hr', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
/** Tags stripped inside maths; `[^<>]` so a `<` with no `>` costs only up to the next `<`. */
const TAG_IN_MATH = /<[^<>]*>/g

const collapse = (s: string): string => s.replace(/[\s\u00a0]+/g, ' ')
const srcOf = (attrs: string): string | null => {
  const m = SRC.exec(attrs)
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null
}

/**
 * `indexOf` for a fixed needle, for callers that search from increasing positions: a found position is reused while
 * it is still ahead, and once there is none, no later search looks again. Linear over all calls together.
 */
function forwardFinder(s: string, needle: string): (from: number) => number {
  let at = -2
  return (from) => {
    if (at === -1) return -1
    if (at < from) at = s.indexOf(needle, from)
    return at
  }
}

/** The field without `[sound:…]` references (`sound:` in any case), and how many there were. */
function dropSounds(s: string): { text: string; sounds: number } {
  const nextClose = forwardFinder(s, ']')
  let out = ''
  let pos = 0
  let sounds = 0
  for (let i = s.indexOf('['); i !== -1; i = s.indexOf('[', i + 1)) {
    if (i < pos || s.slice(i + 1, i + 7).toLowerCase() !== 'sound:') continue
    const close = nextClose(i + 7)
    if (close === -1) break
    out += s.slice(pos, i)
    pos = close + 1
    i = close
    sounds++
  }
  return { text: out + s.slice(pos), sounds }
}

/** The image sources a package field's `<img>` tags name, entity-decoded, in order (repeats kept). */
export function imageSources(html: string): string[] {
  const out: string[] = []
  const nextGt = forwardFinder(html, '>')
  const open = /<img\b/gi
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const gt = nextGt(m.index + 4)
    if (gt === -1) break
    const src = srcOf(html.slice(m.index + 4, gt))
    if (src) out.push(src)
    open.lastIndex = gt + 1
  }
  return out
}

/** Tokenizes a field (sounds already removed) into items; `image` resolves a source to a media hash. */
function tokenize(s: string, image: (src: string) => string | null, images: string[], dropped: string[]): Item[] {
  const items: Item[] = []
  const nextGt = forwardFinder(s, '>')
  const nextInlineClose = forwardFinder(s, '\\)')
  const nextDisplayClose = forwardFinder(s, '\\]')
  const nextCommentClose = forwardFinder(s, '-->')
  const rawEnd = new Map<string, (from: number) => number>()
  let text = ''
  const flush = () => {
    if (text) items.push({ t: 'text', s: collapse(decodeEntities(text)) })
    text = ''
  }
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '[')) {
      const display = s[i + 1] === '['
      const close = (display ? nextDisplayClose : nextInlineClose)(i + 2)
      if (close !== -1) {
        const raw = s.slice(i + 2, close)
        const tex = collapse(decodeEntities(raw.replace(TAG_IN_MATH, ' '))).trim()
        flush()
        // `$` can't appear inside `$…$`; such maths (and empty maths) stays literal text.
        if (tex && !tex.includes('$')) items.push({ t: 'math', tex, display })
        else items.push({ t: 'text', s: collapse(decodeEntities(s.slice(i, close + 2).replace(TAG_IN_MATH, ' '))) })
        i = close + 2
        continue
      }
    }
    if (c === '<') {
      if (s.startsWith(COMMENT_OPEN, i)) {
        flush()
        const end = nextCommentClose(i + 4)
        i = end === -1 ? s.length : end + 3
        continue
      }
      const gt = nextGt(i + 1)
      if (gt !== -1 && s[i + 1] === '!') {
        // A declaration such as <!DOCTYPE …>.
        flush()
        i = gt + 1
        continue
      }
      TAG_AT.lastIndex = i
      const tag = gt === -1 ? null : TAG_AT.exec(s)
      if (tag) {
        flush()
        const closing = tag[1] === '/'
        const name = tag[2].toLowerCase()
        i += tag[0].length
        if (!closing && (name === 'script' || name === 'style')) {
          let find = rawEnd.get(name)
          if (!find) {
            const re = new RegExp(`</${name}`, 'gi')
            let at = -2
            find = (from) => {
              if (at === -1 || at >= from) return at
              re.lastIndex = from
              at = re.exec(s)?.index ?? -1
              return at
            }
            rawEnd.set(name, find)
          }
          const end = find(i)
          const close = end === -1 ? -1 : nextGt(end)
          i = close === -1 ? s.length : close + 1
          continue
        }
        const mark = MARKS[name]
        if (mark) items.push({ t: closing ? 'close' : 'open', k: mark })
        else if (name === 'br') items.push({ t: 'nl' })
        else if (name === 'li') items.push(closing ? { t: 'block' } : { t: 'li' })
        else if (BLOCKS.has(name)) items.push({ t: 'block' })
        else if ((name === 'td' || name === 'th') && closing) items.push({ t: 'text', s: ' ' })
        else if (name === 'img' && !closing) {
          const src = srcOf(tag[3])
          if (src !== null) {
            const hash = image(src)
            if (hash) {
              images.push(src)
              items.push({ t: 'img', hash })
            } else dropped.push(src)
          }
        }
        continue
      }
    }
    text += c
    i++
  }
  flush()
  return items
}

/** Inline content of one line: leaves and bold/italic spans (at most one of each kind open, so two deep). */
type Node = { t: 'text'; s: string } | { t: 'math'; tex: string; display: boolean } | { t: 'img'; hash: string } | { t: 'span'; k: Mark; children: Node[] }
interface Line {
  list: boolean
  nodes: Node[]
}

/**
 * Splits items into lines of inline trees; bold/italic open at a line's end are closed there and reopened after.
 * An open for a mark that is already open is ignored, and so is its matching close, so spans never nest a mark
 * inside itself (`<b><b>x</b></b>` is just bold) and nesting is at most two deep however hostile the field.
 */
function toLines(items: Item[]): Line[] {
  const lines: Line[] = []
  let open: Mark[] = []
  const ignored: Record<Mark, number> = { strong: 0, em: 0 }
  let line: Line = { list: false, nodes: [] }
  let stack: Node[][] = []
  let content = false
  const push = (n: Node, enter = false) => {
    stack[stack.length - 1].push(n)
    if (enter && n.t === 'span') stack.push(n.children)
    if (n.t !== 'span' && (n.t !== 'text' || n.s.trim())) content = true
  }
  const start = (list: boolean) => {
    line = { list, nodes: [] }
    lines.push(line)
    stack = [line.nodes]
    content = false
    for (const k of open) push({ t: 'span', k, children: [] }, true)
  }
  start(false)
  for (const it of items) {
    switch (it.t) {
      case 'text':
      case 'math':
      case 'img':
        push(it.t === 'text' ? { t: 'text', s: it.s } : it.t === 'math' ? { t: 'math', tex: it.tex, display: it.display } : { t: 'img', hash: it.hash })
        break
      case 'open':
        if (open.includes(it.k)) {
          ignored[it.k]++
          break
        }
        open.push(it.k)
        push({ t: 'span', k: it.k, children: [] }, true)
        break
      case 'close': {
        if (ignored[it.k] > 0) {
          ignored[it.k]--
          break
        }
        const at = open.lastIndexOf(it.k)
        if (at === -1) break
        // Close the span and everything opened inside it, then reopen those inner ones.
        const inner = open.slice(at + 1)
        stack.length -= open.length - at
        open = open.slice(0, at)
        for (const k of inner) {
          open.push(k)
          push({ t: 'span', k, children: [] }, true)
        }
        break
      }
      case 'nl':
        start(false)
        break
      case 'block':
        if (content || line.list) start(false)
        break
      case 'li':
        if (!content && !line.list) lines.pop()
        start(true)
        break
    }
  }
  return lines
}

/** Counts of leading and trailing whitespace, without a backtracking regex. */
function edges(s: string): [number, number] {
  let a = 0
  while (a < s.length && /\s/.test(s[a])) a++
  let b = s.length
  while (b > a && /\s/.test(s[b - 1])) b--
  return [a, s.length - b]
}

/** Level 0: everything; 1: no bold/italic; 2: no bold/italic and maths as literal text. */
function serialize(nodes: Node[], level: number): string {
  let out = ''
  for (const n of nodes) {
    if (n.t === 'text') out += escapeText(n.s)
    else if (n.t === 'img') out += mediaRef(n.hash)
    else if (n.t === 'math') out += level >= 2 ? escapeText(n.tex) : n.display ? `$$${n.tex}$$` : `$${n.tex}$`
    else {
      const inner = serialize(n.children, level)
      const [lead, trail] = edges(inner)
      if (level >= 1 || lead === inner.length) {
        out += inner
        continue
      }
      // Markers must touch the text: whitespace inside a span moves outside it.
      const mk = n.k === 'strong' ? '**' : '*'
      out += `${inner.slice(0, lead)}${mk}${inner.slice(lead, inner.length - trail)}${mk}${inner.slice(inner.length - trail)}`
    }
  }
  return out
}

function plainOf(nodes: Node[]): string {
  return nodes.map((n) => (n.t === 'text' ? n.s : n.t === 'math' ? n.tex : n.t === 'img' ? '[image]' : plainOf(n.children))).join('')
}

/** Lines of `s`, whitespace runs as one space, trimmed, empty ones dropped: the comparison the parser check makes. */
const normalise = (s: string): string =>
  s
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')

function render(lines: Line[], level: number): string {
  const out: string[] = []
  for (const line of lines) {
    let text = serialize(line.nodes, level).replace(/[ \t]+/g, ' ').trim()
    // A line that would read as a list item or numbered item is escaped (text inside is already escaped).
    text = text.replace(/^-(?= )/, '\\-').replace(/^(\d{1,9})\.(?= )/, '$1\\.')
    if (line.list) {
      if (text) out.push(`- ${text}`)
    } else out.push(text)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Converts a package field's HTML into formatting source, never passing markup through: `<b>`/`<strong>` → `**`,
 * `<i>`/`<em>` → `*`, `<br>` → a new line, `<div>`/`<p>` (and other blocks) → line boundaries, `<li>` → a `- ` item,
 * `\(…\)` → `$…$`, `\[…\]` → `$$…$$`, `<img src>` → an image reference when `image` resolves the source to a media
 * hash (else it is left out), `[sound:…]` dropped and counted, other tags removed and entities decoded. Literal text
 * goes through `escapeText`, so it stays literal. The result is checked by parsing it back: if its plain text differs
 * from the converted text (formatting the parser can't express, e.g. bold inside a word), the field is rebuilt
 * without bold/italic, then without maths. Linear in the field's length.
 */
export function htmlToSource(html: string, image: (src: string) => string | null = () => null): SourceField {
  const { text: s, sounds } = dropSounds(html.replace(/\r\n?/g, '\n'))
  const images: string[] = []
  const imagesDropped: string[] = []
  const lines = toLines(tokenize(s, image, images, imagesDropped))
  const expected = normalise(
    lines
      .map((l) => {
        const plain = plainOf(l.nodes)
        return l.list ? (plain.trim() ? `- ${plain}` : '') : plain
      })
      .join('\n')
  )
  let text = ''
  let level = 0
  for (; level <= 2; level++) {
    text = render(lines, level)
    if (normalise(toPlainText(text)) === expected) break
  }
  // Level 2 is only text and images, which always read back; stay on it if nothing matched.
  if (level > 2) level = 2
  return { text, sounds, images, imagesDropped, formattingDropped: level > 0 }
}
