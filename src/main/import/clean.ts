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
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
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

/** A cloze note: its notetype says so, or its text has `{{c1::…}}` deletions. Checked before cleaning. */
export function isCloze(rawQuestion: string, notetype?: string): boolean {
  return /cloze/i.test(notetype ?? '') || /\{\{c\d+::/i.test(rawQuestion)
}
