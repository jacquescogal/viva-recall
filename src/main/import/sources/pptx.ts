/**
 * .pptx sources: each slide's text, in the presentation's slide order (`p:sldIdLst` in the presentation part), one
 * section per slide labelled "Slide N" by its position. Notes slides are never opened and pictures are not read.
 */
import { takeText, type SourceFormat } from './format'
import { damagedDocument, mainPart, openArchive, skippingFallbacks } from './ooxml'

const TYPE = '.pptx'

export const pptxFormat: SourceFormat = {
  kind: 'pptx',
  extensions: ['.pptx'],
  async extract(file, budget) {
    const archive = await openArchive(file.path, TYPE)
    const presentation = await mainPart(archive, 'ppt/presentation.xml')
    const ids: string[] = []
    const found = await archive.scan(presentation, {
      open(name, attrs) {
        if (name !== 'p:sldId') return
        const id = attrs.get('r:id')
        if (id !== undefined) ids.push(id)
      }
    })
    if (!found) throw damagedDocument(TYPE, new Error(`no ${presentation}`))
    const rels = await archive.relationships(presentation)

    const sections = []
    const seen = new Set<string>()
    for (const id of ids) {
      const part = rels.get(id)?.part
      if (!part) throw damagedDocument(TYPE, new Error(`slide ${id} has no part`))
      // A slide listed twice is read once: a hostile list can't make the same large part be unpacked again and again.
      if (seen.has(part)) continue
      seen.add(part)
      const paragraphs: string[] = []
      let para: string[] | undefined
      let inText = false
      const flush = (): void => {
        if (para) paragraphs.push(para.join(''))
        para = undefined
      }
      const read = await archive.scan(
        part,
        skippingFallbacks({
          open(name, _attrs, selfClosing) {
            if (name === 'a:p') {
              flush()
              if (!selfClosing) para = []
            } else if (name === 'a:t') inText = !selfClosing
            // Counted like run text, so a flood of them can't grow a paragraph unchecked.
            else if (name === 'a:br' && para) para.push(budget.add('\n'))
          },
          close(name) {
            if (name === 'a:p') flush()
            else if (name === 'a:t') inText = false
          },
          // Text outside a collected element is never decoded.
          text(run) {
            if (inText && para) para.push(takeText(run, budget))
          }
        })
      )
      if (!read) throw damagedDocument(TYPE, new Error(`no ${part}`))
      flush()
      // Numbered by distinct slide, so a slide listed twice leaves no gap.
      sections.push({ label: `Slide ${seen.size}`, text: paragraphs.join('\n') })
    }
    return sections
  }
}
