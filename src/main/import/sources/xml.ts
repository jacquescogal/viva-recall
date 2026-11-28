/**
 * A minimal XML scanner for document parts of untrusted files. It makes one forward pass over the text, so its time
 * is proportional to the input whatever its shape: it keeps no element stack (nesting depth costs nothing and nothing
 * recurses), refuses any document type declaration (so no entity can be declared, let alone expanded), and decodes
 * only the five predefined entities and numeric character references. It does not check well-formedness beyond what
 * it needs to find the next tag; callers only pick text out of known elements.
 *
 * Text is handed over undecoded (`XmlTextRun`): a handler that doesn't collect the current element never pays for
 * decoding it, and one that does can check the run's raw length against its budget first.
 */

export type XmlProblem = 'dtd' | 'malformed'

/** XML the scanner won't read: `dtd` for a document type or other `<!` declaration, `malformed` when it can't find a tag's end. */
export class XmlError extends Error {
  readonly problem: XmlProblem
  constructor(problem: XmlProblem, message: string) {
    super(message)
    this.name = 'XmlError'
    this.problem = problem
  }
}

/** An element's attributes, parsed only when asked for. */
export interface XmlAttributes {
  /** The decoded value of the attribute with this exact (prefixed) name, if present. */
  get(name: string): string | undefined
}

export interface XmlHandler {
  /** An element start tag, `selfClosing` for `<x/>`. Names are as written, prefix included (`w:p`). */
  open?(name: string, attributes: XmlAttributes, selfClosing: boolean): void
  close?(name: string): void
  /** A run of character data between tags, or a CDATA section's content. Never empty. Decode it only if it is wanted. */
  text?(run: XmlTextRun): void
}

/** A run of text as written in the XML, not yet decoded. */
export interface XmlTextRun {
  /** Its length as written (decoding never makes it longer). */
  readonly length: number
  /** True if it is only spaces, tabs and line breaks as written. Linear, allocates nothing. */
  isBlank(): boolean
  /** The text, entities decoded (CDATA as is). Decoded once, on the first call. */
  value(): string
}

function textRun(xml: string, start: number, end: number, cdata: boolean): XmlTextRun {
  let decoded: string | undefined
  return {
    length: end - start,
    isBlank() {
      for (let k = start; k < end; k++) if (!isSpace(xml.charCodeAt(k))) return false
      return true
    },
    value() {
      if (decoded === undefined) decoded = cdata ? xml.slice(start, end) : decodeEntities(xml.slice(start, end))
      return decoded
    }
  }
}

const ENTITY = /&(?:#x([0-9a-fA-F]{1,6})|#([0-9]{1,7})|(lt|gt|amp|quot|apos));/g
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

const fromCodePoint = (cp: number): string =>
  cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '�' : String.fromCodePoint(cp)

/** Decodes the predefined entities and numeric references; any other `&name;` is left as written. */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(ENTITY, (_m, hex: string | undefined, dec: string | undefined, named: string | undefined) =>
    named ? NAMED[named] : fromCodePoint(hex !== undefined ? parseInt(hex, 16) : parseInt(dec as string, 10))
  )
}

const isSpace = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d

/** Parses `name="value"` pairs from a start tag's text after its name. Linear in `raw`; stops at anything unexpected. */
function attributesOf(raw: string): XmlAttributes {
  let parsed: Map<string, string> | undefined
  return {
    get(name) {
      if (!parsed) {
        parsed = new Map()
        let i = 0
        while (i < raw.length) {
          while (i < raw.length && isSpace(raw.charCodeAt(i))) i++
          const eq = raw.indexOf('=', i)
          if (eq < 0) break
          const key = raw.slice(i, eq).trim()
          let q = eq + 1
          while (q < raw.length && isSpace(raw.charCodeAt(q))) q++
          const quote = raw[q]
          if (quote !== '"' && quote !== "'") break
          const end = raw.indexOf(quote, q + 1)
          if (end < 0) break
          if (!parsed.has(key)) parsed.set(key, decodeEntities(raw.slice(q + 1, end)))
          i = end + 1
        }
      }
      return parsed.get(name)
    }
  }
}

/** Scans `xml`, calling `handler` for each start tag, end tag and run of text, in document order. */
export function scanXml(xml: string, handler: XmlHandler): void {
  const n = xml.length
  let i = 0
  const malformed = (what: string): XmlError => new XmlError('malformed', `unterminated ${what}`)
  while (i < n) {
    const lt = xml.indexOf('<', i)
    const textEnd = lt < 0 ? n : lt
    if (textEnd > i && handler.text) handler.text(textRun(xml, i, textEnd, false))
    if (lt < 0) break
    const next = xml.charCodeAt(lt + 1)
    if (next === 0x3f /* ? */) {
      const end = xml.indexOf('?>', lt + 2)
      if (end < 0) throw malformed('processing instruction')
      i = end + 2
    } else if (next === 0x21 /* ! */) {
      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4)
        if (end < 0) throw malformed('comment')
        i = end + 3
      } else if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9)
        if (end < 0) throw malformed('CDATA section')
        if (end > lt + 9) handler.text?.(textRun(xml, lt + 9, end, true))
        i = end + 3
      } else {
        // <!DOCTYPE …>, <!ENTITY …> and the like: never read, so nothing can be declared or expanded.
        throw new XmlError('dtd', 'it declares a document type')
      }
    } else if (next === 0x2f /* / */) {
      const end = xml.indexOf('>', lt + 2)
      if (end < 0) throw malformed('end tag')
      handler.close?.(xml.slice(lt + 2, end).trim())
      i = end + 1
    } else {
      // A start tag: find its '>' outside quoted attribute values. Each character is looked at once.
      let j = lt + 1
      let end = -1
      while (j < n) {
        const c = xml.charCodeAt(j)
        if (c === 0x3e /* > */) {
          end = j
          break
        }
        if (c === 0x22 || c === 0x27) {
          const close = xml.indexOf(c === 0x22 ? '"' : "'", j + 1)
          if (close < 0) break
          j = close + 1
        } else j++
      }
      if (end < 0) throw malformed('start tag')
      const selfClosing = xml.charCodeAt(end - 1) === 0x2f && end - 1 > lt
      const inner = xml.slice(lt + 1, selfClosing ? end - 1 : end)
      let k = 0
      while (k < inner.length && !isSpace(inner.charCodeAt(k))) k++
      handler.open?.(inner.slice(0, k), attributesOf(inner.slice(k)), selfClosing)
      if (selfClosing) handler.close?.(inner.slice(0, k))
      i = end + 1
    }
  }
}

/** Decodes an XML part's bytes: UTF-16 by byte-order mark, UTF-8 otherwise (bad bytes become U+FFFD). */
export function decodeXmlBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16le').decode(swapBytes(bytes.subarray(2)))
  return new TextDecoder('utf-8').decode(bytes) // drops a UTF-8 byte-order mark
}

/** A copy of `bytes` with each pair swapped: big-endian UTF-16 into little-endian. A trailing odd byte is kept. */
export function swapBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out[i] = bytes[i + 1]
    out[i + 1] = bytes[i]
  }
  if (bytes.length % 2) out[bytes.length - 1] = bytes[bytes.length - 1]
  return out
}
