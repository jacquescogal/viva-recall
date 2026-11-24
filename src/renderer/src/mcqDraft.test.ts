import { describe, expect, it } from 'vitest'
import {
  addOption,
  chooseCorrect,
  draftChanged,
  draftErrors,
  draftFromMcq,
  enterInOption,
  newDraft,
  removeOption,
  setOptionText,
  toInputs,
  type McqDraft
} from './mcqDraft'

const fill = (texts: string[], correct?: number): McqDraft => {
  let d = newDraft(texts.length)
  texts.forEach((t, i) => (d = setOptionText(d, i, t)))
  return correct === undefined ? d : chooseCorrect(d, correct)
}

describe('mcqDraft', () => {
  it('starts with three empty slots and nothing correct', () => {
    const d = newDraft()
    expect(d.options.map((o) => o.text)).toEqual(['', '', ''])
    expect(d.correct).toBeNull()
  })

  it('converts to IPC input, dropping blank slots', () => {
    let d = addOption(fill(['Mars', 'Venus', 'Jupiter'], 2))
    d = setOptionText(d, 3, '   ')
    expect(toInputs(d)).toEqual([
      { text: 'Mars', correct: false },
      { text: 'Venus', correct: false },
      { text: 'Jupiter', correct: true }
    ])
    expect(draftErrors('Largest planet?', d)).toEqual([])
  })

  it('reports a missing correct option', () => {
    expect(draftErrors('Largest planet?', fill(['Mars', 'Venus', 'Jupiter']))).toEqual(['Mark exactly one option as correct'])
  })

  it('reports too few options and a repeated option', () => {
    expect(draftErrors('q', fill(['Mars', '', ''], 0))).toEqual(['A multiple-choice question needs at least 2 options'])
    expect(draftErrors('q', fill(['Mars', ' mars ', 'Venus'], 2))).toEqual(['“mars” is listed more than once'])
  })

  it('a correct mark on a blank slot does not count', () => {
    expect(draftErrors('q', fill(['a', 'b', ''], 2))).toEqual(['Mark exactly one option as correct'])
  })

  it('adds up to 8 options and keeps at least 2', () => {
    let d = newDraft()
    for (let i = 0; i < 10; i++) d = addOption(d)
    expect(d.options).toHaveLength(8)
    let two = newDraft(2)
    two = removeOption(two, 0)
    expect(two.options).toHaveLength(2)
  })

  it('removing the correct option clears the mark; removing another keeps it on the same option', () => {
    const d = fill(['a', 'b', 'c', 'd'], 2)
    expect(removeOption(d, 2).correct).toBeNull()
    const kept = removeOption(d, 0)
    expect(toInputs(kept).find((o) => o.correct)?.text).toBe('c')
  })

  it('round-trips a saved card and detects changes', () => {
    const saved = { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 }
    const d = draftFromMcq(saved)
    expect(draftChanged('Q', d, 'Q', saved)).toBe(false)
    expect(draftChanged('Q', setOptionText(d, 0, 'Saturn'), 'Q', saved)).toBe(true)
    expect(draftChanged('Q', chooseCorrect(d, 0), 'Q', saved)).toBe(true)
    expect(draftChanged('Q2', d, 'Q', saved)).toBe(true)
    expect(draftChanged('Q', addOption(d), 'Q', saved)).toBe(false)
  })

  describe('Enter in an option', () => {
    it('moves to the next option, then adds one after the last', () => {
      const d = fill(['Mars', 'Venus', 'Jupiter'])
      expect(enterInOption(d, 0, false)).toEqual({ focus: 1 })
      expect(enterInOption(d, 1, false)).toEqual({ focus: 2 })
      expect(enterInOption(d, 2, false)).toBe('add')
    })

    it('submits from an empty option only when valid', () => {
      const d = addOption(fill(['Mars', 'Venus', 'Jupiter'], 2))
      expect(enterInOption(d, 3, true)).toBe('submit')
      expect(enterInOption(d, 3, false)).toBe('none')
    })

    it('submits from the last option when the list is full', () => {
      const d = fill(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 0)
      expect(enterInOption(d, 7, true)).toBe('submit')
      expect(enterInOption(d, 7, false)).toBe('none')
    })
  })
})
