import { describe, expect, it } from 'vitest'
import { cleanField, isCloze } from './clean'

describe('cleanField', () => {
  it('turns an Anki HTML answer into plain lines', () => {
    expect(cleanField('Makes <b>ATP</b><br>via&nbsp;respiration [sound:atp.mp3]', true)).toEqual({
      text: 'Makes ATP\nvia respiration',
      mediaRemoved: false
    })
  })

  it('treats block closers as line breaks and collapses blank runs', () => {
    expect(cleanField('<div>One</div><div><br></div><div><br></div><div>Two</div>', true).text).toBe('One\n\nTwo')
  })

  it('drops images and reports it', () => {
    expect(cleanField('Name this organelle <img src="mito.png">', false)).toEqual({ text: 'Name this organelle', mediaRemoved: true })
  })

  it('leaves an image-only question empty', () => {
    expect(cleanField('<img src="x.png">', true).text).toBe('')
  })

  it('decodes named and numeric entities', () => {
    expect(cleanField('a &lt; b &amp;&amp; c &#8805; d &#x2192; e &bogus;', true).text).toBe('a < b && c ≥ d → e &bogus;')
  })

  it('keeps a literal < and spacing in a plain field', () => {
    expect(cleanField('  x < 3 and y > 2\n    indented  ', false)).toEqual({ text: 'x < 3 and y > 2\n    indented', mediaRemoved: false })
  })

  it('does not mistake comparisons for tags', () => {
    expect(cleanField('x<y and z>2', false).text).toBe('x<y and z>2')
  })

  it('removes sound references from plain fields too', () => {
    expect(cleanField('Hola [sound:hola.mp3]', false).text).toBe('Hola')
  })

  it('keeps cloze gap markup, hints included, while stripping HTML around and inside gaps', () => {
    expect(cleanField('The {{c1::<b>nucleus</b>}} holds&nbsp;{{c2::DNA::a <i>molecule</i>}}<br>', true).text).toBe('The {{c1::nucleus}} holds {{c2::DNA::a molecule}}')
    expect(cleanField('{{c1::x < y}} and {{c2::z}}', false).text).toBe('{{c1::x < y}} and {{c2::z}}')
  })
})

describe('isCloze', () => {
  it('detects cloze deletions in the text', () => {
    expect(isCloze('The {{c1::nucleus}} holds DNA')).toBe(true)
    expect(isCloze('What is {{this}}?')).toBe(false)
  })

  it('detects a cloze notetype', () => {
    expect(isCloze('Plain text', 'Cloze')).toBe(true)
    expect(isCloze('Plain text', 'Basic (and reversed card)')).toBe(false)
  })
})
