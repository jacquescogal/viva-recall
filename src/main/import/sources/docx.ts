/**
 * .docx sources: the paragraphs of the main document part (`word/document.xml`), in order, split into sections at
 * heading paragraphs. Only run text (`w:t`) is read, with tabs and line breaks; deleted revisions, field codes,
 * headers, footers, comments and notes are not.
 */
import { headingLabel, sectionsAtHeadings, takeText, type Block, type SourceFormat } from './format'
import { damagedDocument, mainPart, openArchive, skippingFallbacks } from './ooxml'

const TYPE = '.docx'

/** Paragraph styles that make a heading: Title, Subtitle and Heading 1 to 9, by their usual style ids. */
const HEADING_STYLE = /^(?:title|subtitle|heading ?[1-9])$/i

export const docxFormat: SourceFormat = {
  kind: 'docx',
  extensions: ['.docx'],
  async extract(file, budget) {
    const archive = await openArchive(file.path, TYPE)
    const part = await mainPart(archive, 'word/document.xml')
    const blocks: Block[] = []
    let para: string[] | undefined
    // Whether each open paragraph is a heading, innermost last: a text box's paragraphs sit inside a run of the
    // paragraph that holds it, which goes on as itself (a heading or not) after them.
    const headings: boolean[] = []
    let inRun = 0
    let inText = false
    const flush = (): void => {
      if (!para) return
      const text = para.join('')
      const label = headings[headings.length - 1] ? headingLabel(text) : ''
      blocks.push(label ? { text, heading: label } : { text })
      para = undefined
    }
    const found = await archive.scan(
      part,
      skippingFallbacks({
        // The scanner reports a self-closing element as an open and a close.
        open(name, attrs, selfClosing) {
          switch (name) {
            case 'w:p':
              // The text so far of a paragraph holding this one ends here; the rest continues after it.
              flush()
              headings.push(false)
              para = []
              break
            case 'w:pStyle':
              if (HEADING_STYLE.test(attrs.get('w:val') ?? '') && headings.length) headings[headings.length - 1] = true
              break
            case 'w:outlineLvl': {
              const level = Number(attrs.get('w:val'))
              if (Number.isInteger(level) && level >= 0 && level <= 8 && headings.length) headings[headings.length - 1] = true
              break
            }
            case 'w:r':
              inRun++
              break
            case 'w:t':
              inText = !selfClosing
              break
            // Counted like run text, so a flood of them can't grow a paragraph unchecked.
            case 'w:tab':
              if (inRun && para) para.push(budget.add('\t'))
              break
            case 'w:br':
            case 'w:cr':
              if (inRun && para) para.push(budget.add('\n'))
              break
            case 'w:noBreakHyphen':
              if (inRun && para) para.push(budget.add('-'))
              break
          }
        },
        close(name) {
          if (name === 'w:p') {
            flush()
            headings.pop()
            if (headings.length) para = []
          } else if (name === 'w:r') inRun = Math.max(0, inRun - 1)
          else if (name === 'w:t') inText = false
        },
        // Text outside a collected element is never decoded.
        text(run) {
          if (inText && para) para.push(takeText(run, budget))
        }
      })
    )
    if (!found) throw damagedDocument(TYPE, new Error(`no ${part}`))
    flush()
    return sectionsAtHeadings(blocks)
  }
}
