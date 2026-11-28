// Tests and the e2e run only: builds small .docx and .pptx files in code (with fflate), so no binary fixtures are
// committed. Only the parts the source reader looks at are written.
import { strToU8, zipSync, type Zippable } from 'fflate'

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const PML = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const rootRels = (target: string): string =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="${target}"/></Relationships>`

export interface DocxParagraph {
  text: string
  /** A paragraph style id, e.g. "Heading1". */
  style?: string
}

/** The `w:body` content for these paragraphs. */
export const docxBody = (paragraphs: readonly DocxParagraph[]): string =>
  paragraphs
    .map(
      (p) =>
        `<w:p>${p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${esc(p.text)}</w:t></w:r></w:p>`
    )
    .join('')

/** A document part around `body` (raw `w:body` content). */
export const documentXml = (body: string): string => `${XML}<w:document ${W}><w:body>${body}</w:body></w:document>`

/** A .docx file. `document` replaces the whole document part (raw XML, or bytes); `extra` adds or replaces parts. */
export function docxBytes(
  content: readonly DocxParagraph[] | { document: string | Uint8Array },
  extra: Zippable = {},
  level = 6
): Uint8Array {
  const doc = Array.isArray(content) ? documentXml(docxBody(content)) : (content as { document: string | Uint8Array }).document
  return zipSync(
    {
      '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
      '_rels/.rels': strToU8(rootRels('word/document.xml')),
      'word/document.xml': typeof doc === 'string' ? strToU8(doc) : doc,
      ...extra
    },
    { level: level as 6 }
  )
}

/** One slide's XML: a text box per paragraph list. */
export const slideXml = (paragraphs: readonly string[]): string =>
  `${XML}<p:sld ${PML}><p:cSld><p:spTree><p:sp><p:txBody>${paragraphs
    .map((t) => `<a:p><a:r><a:t>${esc(t)}</a:t></a:r></a:p>`)
    .join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`

export interface PptxOptions {
  /** The slide part number of each slide, in presentation order (default 1, 2, 3, …). */
  partNumbers?: number[]
  /** Speaker notes for the slide at each index. */
  notes?: Record<number, string>
}

/** A .pptx file with these slides (each a list of paragraphs) in this order. */
export function pptxBytes(slides: readonly (readonly string[])[], options: PptxOptions = {}): Uint8Array {
  const numbers = options.partNumbers ?? slides.map((_s, i) => i + 1)
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
    '_rels/.rels': strToU8(rootRels('ppt/presentation.xml')),
    'ppt/presentation.xml': strToU8(
      `${XML}<p:presentation ${PML}><p:sldIdLst>${slides
        .map((_s, i) => `<p:sldId id="${256 + i}" r:id="rId${10 + i}"/>`)
        .join('')}</p:sldIdLst></p:presentation>`
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides
        .map((_s, i) => `<Relationship Id="rId${10 + i}" Type="${REL}/slide" Target="slides/slide${numbers[i]}.xml"/>`)
        .join('')}</Relationships>`
    )
  }
  slides.forEach((paragraphs, i) => {
    files[`ppt/slides/slide${numbers[i]}.xml`] = strToU8(slideXml(paragraphs))
    const note = options.notes?.[i]
    if (note !== undefined) {
      files[`ppt/slides/_rels/slide${numbers[i]}.xml.rels`] = strToU8(
        `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide${numbers[i]}.xml"/></Relationships>`
      )
      files[`ppt/notesSlides/notesSlide${numbers[i]}.xml`] = strToU8(slideXml([note]).replace(/p:sld\b/g, 'p:notes'))
    }
  })
  return zipSync(files)
}

/** The three-slide presentation the e2e run reads through the built source reader. */
export const E2E_SLIDES: readonly (readonly string[])[] = [
  ['Cells', 'The basic unit of life.'],
  ['Mitochondria', 'Make ATP.'],
  ['Ribosomes', 'Build proteins.']
]

/**
 * A copy of the zip `bytes` with the entry `name`'s declared uncompressed size set to `size`, in both its central
 * directory record and its local header: a part that lies about its size, or one that declares a huge size.
 */
export function withDeclaredSize(bytes: Uint8Array, name: string, size: number): Uint8Array {
  const out = new Uint8Array(bytes)
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  const wanted = strToU8(name)
  for (let at = 0; at + 46 <= out.length; at++) {
    if (view.getUint32(at, true) !== 0x02014b50) continue
    const nameLen = view.getUint16(at + 28, true)
    const got = out.subarray(at + 46, at + 46 + nameLen)
    if (got.length !== wanted.length || got.some((b, i) => b !== wanted[i])) continue
    view.setUint32(at + 24, size, true)
    view.setUint32(view.getUint32(at + 42, true) + 22, size, true)
    return out
  }
  throw new Error(`no entry ${name}`)
}
