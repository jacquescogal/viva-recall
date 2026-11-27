import { describe, expect, it } from 'vitest'
import { clozeKey, clozeSummary, highestGap, insertGap } from './clozeDraft'

const PC = { mac: false }
const MAC = { mac: true }

describe('clozeKey', () => {
  it('Ctrl+Shift+C is the next number and Ctrl+Alt+Shift+C the same, on Windows and Linux', () => {
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true }, PC)).toBe('next')
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, altKey: true, shiftKey: true }, PC)).toBe('same')
    const altGr = (k: string) => k === 'AltGraph'
    expect(clozeKey({ key: 'Ć', code: 'KeyC', ctrlKey: true, altKey: true, shiftKey: true, getModifierState: altGr }, PC)).toBe(null)
  })

  it('⌘⇧C and ⌘⌥⇧C on macOS, read from the physical key since Option changes the character', () => {
    expect(clozeKey({ key: 'c', code: 'KeyC', metaKey: true, shiftKey: true }, MAC)).toBe('next')
    expect(clozeKey({ key: 'Ç', code: 'KeyC', metaKey: true, altKey: true, shiftKey: true }, MAC)).toBe('same')
  })

  it('falls back to the typed key when there is no code', () => {
    expect(clozeKey({ key: 'C', ctrlKey: true, shiftKey: true }, PC)).toBe('next')
  })

  it('ignores Copy, other modifiers, the wrong platform modifier, held keys and IME composition', () => {
    expect(clozeKey({ key: 'c', code: 'KeyC', ctrlKey: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', shiftKey: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', metaKey: true, shiftKey: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true }, MAC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, metaKey: true, shiftKey: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true, repeat: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true, isComposing: true }, PC)).toBeNull()
    expect(clozeKey({ key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true }, PC)).toBeNull()
  })
})

describe('highestGap', () => {
  it('is 0 without gaps and the highest number otherwise, even in a passage that does not parse yet', () => {
    expect(highestGap('No gaps here')).toBe(0)
    expect(highestGap('{{c1::a}} {{c3::b}} {{c2::c}}')).toBe(3)
    expect(highestGap('{{c1::a}} and {{c2::}}')).toBe(2)
  })
})

describe('insertGap', () => {
  const S = 'The powerhouse of the cell is the mitochondria'
  const at = (text: string, word: string) => [text.indexOf(word), text.indexOf(word) + word.length] as const

  it('wraps the selection in c1 and puts the caret after the gap', () => {
    const [s, e] = at(S, 'mitochondria')
    const r = insertGap(S, s, e, 'next')
    expect(r.text).toBe('The powerhouse of the cell is the {{c1::mitochondria}}')
    expect([r.start, r.end]).toEqual([r.text.length, r.text.length])
  })

  it('next numbers one above the highest; same reuses the highest', () => {
    const text = '{{c1::A}} and {{c2::B}} and word'
    const [s, e] = at(text, 'word')
    expect(insertGap(text, s, e, 'next').text).toBe('{{c1::A}} and {{c2::B}} and {{c3::word}}')
    expect(insertGap(text, s, e, 'same').text).toBe('{{c1::A}} and {{c2::B}} and {{c2::word}}')
  })

  it('same in a passage without gaps uses c1', () => {
    expect(insertGap('word', 0, 4, 'same').text).toBe('{{c1::word}}')
  })

  it('leaves spaces around the selection outside the gap', () => {
    const text = 'the cell is here'
    const r = insertGap(text, 3, 9, 'next')
    expect(r.text).toBe('the {{c1::cell}} is here')
    expect(r.start).toBe('the {{c1::cell}}'.length)
    // As one replacement: only the trimmed selection is replaced.
    expect([r.from, r.to, r.insert]).toEqual([4, 8, '{{c1::cell}}'])
    expect(text.slice(0, r.from) + r.insert + text.slice(r.to)).toBe(r.text)
  })

  it('a backwards selection works the same', () => {
    expect(insertGap('a word b', 6, 2, 'next').text).toBe('a {{c1::word}} b')
  })

  it('with no selection inserts an empty gap with the caret inside it', () => {
    const r = insertGap('The  is green', 4, 4, 'next')
    expect(r.text).toBe('The {{c1::}} is green')
    expect([r.start, r.end]).toEqual([10, 10])
    expect(r.text.slice(r.start)).toBe('}} is green')
  })

  it('a selection of only spaces inserts an empty gap where it starts, keeping the spaces', () => {
    const r = insertGap('a   b', 1, 4, 'next')
    expect(r.text).toBe('a{{c1::}}   b')
    expect([r.from, r.to, r.insert]).toEqual([1, 1, '{{c1::}}'])
  })
})

describe('clozeSummary', () => {
  it('counts cards by distinct gap number', () => {
    expect(clozeSummary('The {{c1::mitochondria}}')).toEqual({ ok: true, cards: 1, message: 'Makes 1 card' })
    expect(clozeSummary('{{c1::a}} {{c2::b}} {{c2::c}}')).toMatchObject({ ok: true, cards: 2, message: 'Makes 2 cards' })
  })

  it('names the problem with an invalid passage', () => {
    expect(clozeSummary('No gaps')).toEqual({ ok: false, errors: ['The passage has no gaps: mark one as {{c1::text}}'] })
    expect(clozeSummary('The {{c1::}}')).toMatchObject({ ok: false, errors: [expect.stringMatching(/Gap c1 is empty/)] })
  })
})
