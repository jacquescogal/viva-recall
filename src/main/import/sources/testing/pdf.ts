// Tests only: builds small PDF files in code, so no binary fixtures are committed. Text is drawn in the standard
// Helvetica font, which a reader can map to Unicode without loading any font file.
import { createHash } from 'node:crypto'
import { deflateRawSync, deflateSync, constants as zlib } from 'node:zlib'

const latin1 = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff)

function concat(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0
  for (const p of parts) length += p.length
  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** A PDF literal string: `(text)` with its backslashes and parentheses escaped. */
export const pdfString = (text: string): string => `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`

/** One object's body (what goes between `N 0 obj` and `endobj`): a dictionary, an array, or a stream. */
export type PdfBody = string | Uint8Array

/** A stream object's body: `dict` (without the brackets or /Length) and its (already encoded) data. */
export function pdfStream(dict: string, data: string | Uint8Array): Uint8Array {
  const bytes = typeof data === 'string' ? latin1(data) : data
  return concat([latin1(`<< ${dict} /Length ${bytes.length} >>\nstream\n`), bytes, latin1('\nendstream')])
}

export interface PdfFileOptions {
  /** Extra trailer entries, e.g. `/Encrypt 9 0 R /ID [<..> <..>]`. */
  trailer?: string
  /** Write the cross-reference table with every offset wrong and `startxref` pointing past the end. */
  brokenXref?: boolean
}

/**
 * A PDF file from `objects` (object 1 is the catalog; object N is `objects[N - 1]`), with a correct cross-reference
 * table unless `brokenXref`.
 */
export function pdfFile(objects: readonly PdfBody[], options: PdfFileOptions = {}): Uint8Array {
  const parts: Uint8Array[] = [latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')]
  let at = parts[0].length
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(at)
    const obj = concat([latin1(`${i + 1} 0 obj\n`), typeof body === 'string' ? latin1(body) : body, latin1('\nendobj\n')])
    parts.push(obj)
    at += obj.length
  })
  const xrefAt = at
  const entry = (offset: number): string => `${String(options.brokenXref ? offset + 7 : offset).padStart(10, '0')} 00000 n \n`
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(entry).join('')}`
  parts.push(
    latin1(
      `${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${options.trailer ?? ''} >>\nstartxref\n${options.brokenXref ? xrefAt + 100_000 : xrefAt}\n%%EOF\n`
    )
  )
  return concat(parts)
}

/** A content stream drawing `lines` one under another in Helvetica (resource /F1). */
export const textContent = (lines: readonly string[]): string =>
  `BT /F1 12 Tf 72 720 Td 14 TL ${lines.map((l, i) => `${i ? 'T* ' : ''}${pdfString(l)} Tj`).join(' ')} ET`

const HELVETICA = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'

export interface PdfPage {
  /** The page's content stream (raw operators), or its text lines. */
  content: string | readonly string[]
  /** Extra page resources, e.g. `/XObject << /Im1 9 0 R >>`. */
  resources?: string
}

export interface TextPdfOptions extends PdfFileOptions {
  /** Extra objects appended after the pages (numbered from `firstExtraObject(pages.length)`). */
  extra?: readonly PdfBody[]
  /** Extra catalog entries, e.g. `/OpenAction 9 0 R`. */
  catalog?: string
  /** Encodes each content stream (e.g. to compress or encrypt it), given its object number. */
  encode?: (data: Uint8Array, objectNumber: number) => { data: Uint8Array; dict?: string }
}

/** Object number of the first `extra` object in `textPdf` for this many pages. */
export const firstExtraObject = (pages: number): number => 4 + pages * 2

/** A PDF of these pages: catalog 1, page tree 2, font 3, then each page and its content stream, then `extra`. */
export function textPdf(pages: readonly (PdfPage | readonly string[])[], options: TextPdfOptions = {}): Uint8Array {
  const objects: PdfBody[] = [
    `<< /Type /Catalog /Pages 2 0 R ${options.catalog ?? ''} >>`,
    `<< /Type /Pages /Kids [${pages.map((_p, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} /MediaBox [0 0 612 792] >>`,
    HELVETICA
  ]
  pages.forEach((p, i) => {
    const page: PdfPage = Array.isArray(p) ? { content: p as readonly string[] } : (p as PdfPage)
    const content = typeof page.content === 'string' ? page.content : textContent(page.content)
    const contentNumber = 5 + i * 2
    const encoded = options.encode?.(latin1(content), contentNumber) ?? { data: latin1(content) }
    objects.push(
      `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R >> ${page.resources ?? ''} >> /Contents ${contentNumber} 0 R >>`,
      pdfStream(encoded.dict ?? '', encoded.data)
    )
  })
  objects.push(...(options.extra ?? []))
  return pdfFile(objects, options)
}

/** A one-page PDF whose page only draws a small grey image: no text layer, like a scanned page. */
export function imageOnlyPdf(): Uint8Array {
  const image = pdfStream('/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8', new Uint8Array([0, 255, 255, 0]))
  return textPdf([{ content: 'q 200 0 0 200 72 500 cm /Im1 Do Q', resources: `/XObject << /Im1 ${firstExtraObject(1)} 0 R >>` }], {
    extra: [image]
  })
}

/**
 * `count` tiny pages sharing one content stream: a huge page count in a small file. With `fanOut`, the page tree is
 * balanced, each node holding at most that many kids (as PDF writers lay out long documents); without it, every page
 * is a kid of the root.
 */
export function manyPagesPdf(count: number, content: string, fanOut?: number): Uint8Array {
  const objects: PdfBody[] = ['<< /Type /Catalog /Pages 2 0 R >>', '', HELVETICA, pdfStream('', content)]
  const add = (body: string): number => objects.push(body)
  // Leaves first, then each level of the tree above them, the root (object 2) last.
  let level: { ref: number; count: number }[] = []
  for (let i = 0; i < count; i++) level.push({ ref: add('<< /Type /Page /Parent PARENT /Contents 4 0 R >>'), count: 1 })
  const width = fanOut ?? Math.max(1, count)
  while (level.length > width) {
    const next: { ref: number; count: number }[] = []
    for (let i = 0; i < level.length; i += width) {
      const kids = level.slice(i, i + width)
      const total = kids.reduce((s, k) => s + k.count, 0)
      const ref = add(`<< /Type /Pages /Parent PARENT /Kids [${kids.map((k) => `${k.ref} 0 R`).join(' ')}] /Count ${total} >>`)
      for (const k of kids) objects[k.ref - 1] = (objects[k.ref - 1] as string).replace('PARENT', `${ref} 0 R`)
      next.push({ ref, count: total })
    }
    level = next
  }
  for (const k of level) objects[k.ref - 1] = (objects[k.ref - 1] as string).replace('PARENT', '2 0 R')
  objects[1] = `<< /Type /Pages /Kids [${level.map((k) => `${k.ref} 0 R`).join(' ')}] /Count ${count} /MediaBox [0 0 1 1] /Resources << /Font << /F1 3 0 R >> >> >>`
  return pdfFile(objects)
}

/**
 * A FlateDecode stream body that inflates to `bytes` zero bytes from a small file: one byte-aligned deflate block of
 * zeros repeated (each block is independent), then a final empty block. No checksum is given.
 */
export function zeroBomb(bytes: number): { data: Uint8Array; dict: string } {
  const BLOCK = 16 * 1024 * 1024
  const block = deflateRawSync(new Uint8Array(BLOCK), { level: 9, finishFlush: zlib.Z_FULL_FLUSH })
  const n = Math.max(1, Math.ceil(bytes / BLOCK))
  const out = new Uint8Array(2 + n * block.length + 2)
  out.set([0x78, 0xda])
  for (let i = 0; i < n; i++) out.set(block, 2 + i * block.length)
  out.set([0x03, 0x00], 2 + n * block.length)
  return { data: out, dict: '/Filter /FlateDecode' }
}

/** Flate-compresses a content stream. */
export const flate = (data: Uint8Array): { data: Uint8Array; dict: string } => ({ data: deflateSync(data), dict: '/Filter /FlateDecode' })

const PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68,
  0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a
])
const pad = (password: string): Uint8Array => concat([latin1(password), PADDING]).subarray(0, 32)
const md5 = (...parts: Uint8Array[]): Uint8Array => {
  const h = createHash('md5')
  for (const p of parts) h.update(p)
  return new Uint8Array(h.digest())
}
function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = Uint8Array.from({ length: 256 }, (_v, i) => i)
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff
    ;[s[i], s[j]] = [s[j], s[i]]
  }
  const out = new Uint8Array(data.length)
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 0xff
    j = (j + s[i]) & 0xff
    ;[s[i], s[j]] = [s[j], s[i]]
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff]
  }
  return out
}
const hex = (b: Uint8Array): string => Buffer.from(b).toString('hex')

/**
 * A text PDF encrypted with the standard security handler (revision 2, 40-bit RC4): opening it needs `userPassword`
 * (none when empty, as for a file that only restricts copying or printing).
 */
export function encryptedPdf(pages: readonly (readonly string[])[], userPassword: string, ownerPassword = 'owner'): Uint8Array {
  const id = md5(latin1('viva-recall-test'))
  const P = -44
  const o = rc4(md5(pad(ownerPassword)).subarray(0, 5), pad(userPassword))
  const p = new Uint8Array(4)
  new DataView(p.buffer).setInt32(0, P, true)
  const key = md5(pad(userPassword), o, p, id).subarray(0, 5)
  const u = rc4(key, PADDING)
  const encryptNumber = firstExtraObject(pages.length)
  return textPdf(pages, {
    encode: (data, n) => ({ data: rc4(md5(key, Uint8Array.from([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, 0, 0])).subarray(0, 10), data) }),
    extra: [`<< /Filter /Standard /V 1 /R 2 /O <${hex(o)}> /U <${hex(u)}> /P ${P} >>`],
    trailer: `/Encrypt ${encryptNumber} 0 R /ID [<${hex(id)}> <${hex(id)}>]`
  })
}
