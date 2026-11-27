import { describe, expect, it } from 'vitest'
import { deriveNoteCards, fieldsFromCardText, validateNoteFields } from './cardNotes'
import { CLOZE_MAX_NUMBERS, clozeCard, clozeCards, clozePassage, parseCloze, replaceHiddenTexts } from './cloze'

const errorsOf = (text: string) => {
  const p = parseCloze(text)
  return p.ok ? [] : p.errors
}

describe('parseCloze', () => {
  it('finds gaps by number, with hints and repeats', () => {
    const p = parseCloze('The {{c1::mitochondria}} makes {{c2:: ATP :: energy molecule }} and {{c1::heat}}')
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.numbers).toEqual([1, 2])
    expect(p.gaps.map(({ n, text, hint }) => ({ n, text, hint }))).toEqual([
      { n: 1, text: 'mitochondria', hint: null },
      { n: 2, text: 'ATP', hint: 'energy molecule' },
      { n: 1, text: 'heat', hint: null }
    ])
  })

  it('treats an empty hint as none and stray braces as text', () => {
    const p = parseCloze('a }} b {{c3::x::}} {{ c')
    expect(p.ok && p.gaps[0]).toMatchObject({ n: 3, text: 'x', hint: null })
  })

  it('splits text from hint at the first "::"', () => {
    const p = parseCloze('{{c1::a::b::c}}')
    expect(p.ok && p.gaps[0]).toMatchObject({ n: 1, text: 'a', hint: 'b::c' })
  })

  it('refuses a passage without gaps', () => {
    expect(errorsOf('The mitochondria makes ATP')).toEqual([expect.stringMatching(/no gaps/)])
  })

  it('refuses a nested gap', () => {
    expect(errorsOf('{{c1::outer {{c2::inner}} text}}')).toEqual([expect.stringMatching(/inside another gap/)])
  })

  it('refuses an unclosed gap', () => {
    expect(errorsOf('The {{c1::mitochondria makes ATP')).toEqual([expect.stringMatching(/not closed/)])
    expect(errorsOf('{{c1::ok}} then {{c2::open')).toEqual([expect.stringMatching(/not closed/)])
    // A later gap's "}}" would close it, so the unclosed gap reads as holding the later one.
    expect(errorsOf('{{c1::open then {{c2::later}} end')).toEqual([expect.stringMatching(/inside another gap/)])
  })

  it('refuses an empty gap', () => {
    expect(errorsOf('The {{c1::  }} makes ATP')).toEqual([expect.stringMatching(/c1 is empty/)])
    expect(errorsOf('The {{c1::::hint}} makes ATP')).toEqual([expect.stringMatching(/c1 is empty/)])
  })

  it('refuses gap numbers out of range', () => {
    expect(errorsOf('{{c0::x}}')).toEqual([expect.stringMatching(/c1 to c999/)])
    expect(errorsOf('{{c1000::x}}')).toEqual([expect.stringMatching(/c1 to c999/)])
  })

  it('allows 20 numbers and refuses 21', () => {
    const passage = (k: number) => Array.from({ length: k }, (_, i) => `{{c${i + 1}::w${i}}}`).join(' ')
    expect(parseCloze(passage(CLOZE_MAX_NUMBERS)).ok).toBe(true)
    expect(errorsOf(passage(CLOZE_MAX_NUMBERS + 1))).toEqual([expect.stringMatching(/at most 20 gap numbers \(this one has 21\)/)])
  })
})

describe('cloze card text', () => {
  const text = 'The {{c1::mitochondria}} makes {{c2::ATP::energy molecule}}'

  it('hides one number and fills the others', () => {
    expect(clozeCard(text, 1)).toEqual({ question: 'The […] makes ATP', answer: 'mitochondria' })
    expect(clozeCard(text, 2)).toEqual({ question: 'The mitochondria makes [energy molecule]', answer: 'ATP' })
    expect(clozePassage(text)).toBe('The mitochondria makes ATP')
  })

  it('joins repeated spans with "; "', () => {
    expect(clozeCard('{{c1::Na}} and {{c1::K}} pumps', 1)).toEqual({ question: '[…] and […] pumps', answer: 'Na; K' })
  })

  it('makes one card per number in ascending order', () => {
    expect(clozeCards('{{c3::c}} {{c1::a}} {{c3::d}}').map((c) => [c.ord, c.question, c.answer])).toEqual([
      [1, 'c […] d', 'a'],
      [3, '[…] a […]', 'c; d']
    ])
  })

  it('throws on an invalid passage or a missing number', () => {
    expect(() => clozeCard('no gaps', 1)).toThrow(/no gaps/)
    expect(() => clozeCard(text, 3)).toThrow(/no gap c3/)
    expect(() => clozePassage('{{c1::open')).toThrow(/not closed/)
  })
})

describe('cloze notes', () => {
  it('trims fields, allows a blank extra and derives one card per number', () => {
    const v = validateNoteFields('cloze', { text: '  {{c1::a}} b {{c2::c}} ', extra: '  ' })
    expect(v).toEqual({ ok: true, value: { text: '{{c1::a}} b {{c2::c}}', extra: '' } })
    if (!v.ok) return
    expect(deriveNoteCards('cloze', v.value)).toEqual([
      { ord: 1, question: '[…] b c', answer: 'a' },
      { ord: 2, question: 'a b […]', answer: 'c' }
    ])
  })

  it('refuses a blank or invalid passage and unknown fields', () => {
    expect(validateNoteFields('cloze', { text: ' ', extra: '' })).toEqual({ ok: false, errors: ['The passage can’t be blank'] })
    expect(validateNoteFields('cloze', { text: 'plain', extra: '' })).toMatchObject({ ok: false, errors: [expect.stringMatching(/no gaps/)] })
    expect(validateNoteFields('cloze', { text: '{{c1::a}}', front: 'x' })).toMatchObject({ ok: false, errors: ['Unknown field: front'] })
  })

  it('has no card-text edit', () => {
    expect(fieldsFromCardText('cloze', 1, 'q', 'a')).toBeNull()
  })
})

describe('replaceHiddenTexts', () => {
  it('replaces every hidden text in passage order, keeping numbers, hints and the text around the gaps', () => {
    expect(replaceHiddenTexts('{{c1::Paris::city}} is in {{c2::France}}', [' Lyon ', 'Gaul'])).toBe('{{c1::Lyon::city}} is in {{c2::Gaul}}')
    expect(replaceHiddenTexts('{{c1::a}} and {{c1::b::hint}}', ['x', 'y'])).toBe('{{c1::x}} and {{c1::y::hint}}')
    expect(replaceHiddenTexts('The price of one apple is {{c1::$5}}.', ['$4'])).toBe('The price of one apple is {{c1::$4}}.')
  })

  it('refuses a wrong number of texts, an invalid passage and text that would break a gap', () => {
    expect(replaceHiddenTexts('{{c1::a}} and {{c2::b}}', ['x'])).toBeNull()
    expect(replaceHiddenTexts('{{c1::a}}', ['x', 'y'])).toBeNull()
    expect(replaceHiddenTexts('{{c1::a', ['x'])).toBeNull()
    for (const bad of ['', '  ', 'a}}b', 'a::b', '{{c2::b']) expect(replaceHiddenTexts('{{c1::a}}', [bad])).toBeNull()
  })
})
