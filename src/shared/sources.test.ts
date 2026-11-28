import { describe, expect, it } from 'vitest'
import { joinSections, sectionsTooLongMessage, sourceLimitsText } from './sources'

const formats = (extensions: string[]) => ({ extensions, maxBytes: 20 * 1024 * 1024, maxCharacters: 20_000 })

describe('sourceLimitsText', () => {
  it('names PDF first once it can be read', () => {
    expect(sourceLimitsText(formats(['.txt', '.md', '.docx', '.pptx', '.pdf']))).toBe(
      'PDF, Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text.'
    )
  })

  it('leaves PDF out while it can’t be read', () => {
    expect(sourceLimitsText(formats(['.txt', '.md', '.docx', '.pptx']))).toBe(
      'Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text.'
    )
  })

  it('shows an unnamed extension as itself, last', () => {
    expect(sourceLimitsText(formats(['.md', '.rtf']))).toMatch(/^Markdown or \.rtf, up to/)
  })
})

describe('joinSections', () => {
  it('joins the sections’ text with a blank line', () => {
    expect(joinSections([{ label: 'A', text: '# A\none' }, { label: 'B', text: 'two' }])).toBe('# A\none\n\ntwo')
  })
})

describe('sectionsTooLongMessage', () => {
  it('gives the count and the limit', () => {
    expect(sectionsTooLongMessage(23_456, 20_000)).toBe('Too much for one run: 23,456 of 20,000 characters. Untick some sections.')
  })
})
