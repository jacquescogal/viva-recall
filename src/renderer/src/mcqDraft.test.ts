import { describe, expect, it } from 'vitest'
import {
  addOption,
  applyGenerated,
  applyGeneratedIfCurrent,
  canAdd,
  canRemove,
  draftChanged,
  draftErrors,
  freeTextHints,
  draftFromMcq,
  enterInOption,
  generateRequest,
  newDraft,
  removeOption,
  reworkContext,
  setOptionText,
  toInputs,
  type McqDraft
} from './mcqDraft'

/** A draft whose first text is the answer row. */
const fill = (texts: string[]): McqDraft => {
  let d = newDraft(texts.length)
  while (d.options.length < texts.length) d = { ...d, options: [...d.options, { id: d.nextId, text: '' }], nextId: d.nextId + 1 }
  texts.forEach((t, i) => (d = setOptionText(d, i, t)))
  return d
}
const texts = (d: McqDraft) => d.options.map((o) => o.text)

describe('mcqDraft', () => {
  it('starts with the configured number of rows, answer included, kept within 2–4', () => {
    expect(texts(newDraft())).toEqual(['', ''])
    expect(texts(newDraft(3))).toEqual(['', '', ''])
    expect(newDraft(1).options).toHaveLength(2)
    expect(newDraft(9).options).toHaveLength(4)
  })

  it('converts to IPC input with the answer row first and correct, dropping blank rows', () => {
    const d = setOptionText(addOption(fill(['Jupiter', 'Mars', 'Venus'])), 3, '   ')
    expect(toInputs(d)).toEqual([
      { text: 'Jupiter', correct: true },
      { text: 'Mars', correct: false },
      { text: 'Venus', correct: false }
    ])
    expect(draftErrors('Largest planet?', d)).toEqual([])
  })

  it('asks for the answer when the answer row is blank', () => {
    expect(draftErrors('Largest planet?', fill(['', 'Mars', 'Venus']))).toEqual(['Write the answer'])
  })

  it('needs the answer plus at least one wrong option, and reports a repeated option', () => {
    expect(draftErrors('q', fill(['Mars', '']))).toEqual(['Add at least one wrong option'])
    expect(draftErrors('q', fill(['Mars', ' mars ', 'Venus']))).toEqual(['Change the repeated option “mars”'])
  })

  it('says what to do in the editor’s order: question, answer, options, all as instructions', () => {
    expect(draftErrors('', fill(['', '']))).toEqual(['Write a question', 'Write the answer', 'Add at least one wrong option'])
    // A wrong option is written: the answer is what is missing, not another option.
    expect(draftErrors('', fill(['', 'Mars']))).toEqual(['Write a question', 'Write the answer'])
  })

  it('names what a free-text card still needs', () => {
    expect(freeTextHints('', '')).toEqual(['Write a question', 'Write the answer'])
    expect(freeTextHints('q', ' ')).toEqual(['Write the answer'])
    expect(freeTextHints('q', 'a')).toEqual([])
  })

  it('adds rows up to 4 and removes wrong rows down to 2, never the answer row', () => {
    let d = newDraft()
    for (let i = 0; i < 5; i++) d = addOption(d)
    expect(d.options).toHaveLength(4)
    expect(canAdd(d)).toBe(false)
    expect(removeOption(d, 0)).toBe(d)
    expect(canRemove(d, 0)).toBe(false)
    const two = removeOption(removeOption(d, 3), 2)
    expect(two.options).toHaveLength(2)
    expect(canRemove(two, 1)).toBe(false)
    expect(removeOption(two, 1)).toBe(two)
  })

  it('removing a wrong row keeps the answer on top', () => {
    const d = removeOption(fill(['Jupiter', 'Mars', 'Venus']), 1)
    expect(texts(d)).toEqual(['Jupiter', 'Venus'])
  })

  it('opens a saved card with its correct option in the answer row, and saving keeps it correct', () => {
    const saved = { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 }
    const d = draftFromMcq(saved)
    expect(texts(d)).toEqual(['Jupiter', 'Mars', 'Venus'])
    expect(toInputs(d).find((o) => o.correct)?.text).toBe('Jupiter')
  })

  it('detects changes against the saved card regardless of stored order', () => {
    const saved = { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 }
    const d = draftFromMcq(saved)
    expect(draftChanged('Q', d, 'Q', saved)).toBe(false)
    expect(draftChanged('Q', setOptionText(d, 1, 'Saturn'), 'Q', saved)).toBe(true)
    expect(draftChanged('Q', setOptionText(d, 0, 'Saturn'), 'Q', saved)).toBe(true)
    expect(draftChanged('Q2', d, 'Q', saved)).toBe(true)
    expect(draftChanged('Q', addOption(d), 'Q', saved)).toBe(false)
  })

  describe('Generate', () => {
    it('with an answer and two empty rows, asks for 2 and fills only the empty rows', () => {
      const d = fill(['Jupiter', '', ''])
      expect(generateRequest(' Largest planet? ', d)).toEqual({ question: 'Largest planet?', answer: 'Jupiter', wrong: [], slots: 2 })
      const g = applyGenerated(d, { answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
      expect(texts(g)).toEqual(['Jupiter', 'Saturn', 'Neptune'])
    })

    it('with a question only, fills the answer row and the empty rows', () => {
      const d = newDraft(3)
      expect(generateRequest('Largest planet?', d)).toEqual({ question: 'Largest planet?', answer: null, wrong: [], slots: 3 })
      expect(texts(applyGenerated(d, { answer: 'Jupiter', wrong: ['Saturn', 'Mars'] }))).toEqual(['Jupiter', 'Saturn', 'Mars'])
    })

    it('sends filled wrong options and keeps them in place', () => {
      const d = fill(['', 'Mars', '', 'Venus'])
      expect(generateRequest('Q?', d)).toEqual({ question: 'Q?', answer: null, wrong: ['Mars', 'Venus'], slots: 2 })
      expect(texts(applyGenerated(d, { answer: 'Jupiter', wrong: ['Saturn'] }))).toEqual(['Jupiter', 'Mars', 'Saturn', 'Venus'])
    })

    it('has nothing to ask with a blank question, no empty row, or more than 4 rows', () => {
      expect(generateRequest('  ', newDraft())).toBeNull()
      expect(generateRequest('Q?', fill(['a', 'b']))).toBeNull()
      expect(generateRequest('Q?', fill(['a', 'b', 'c', 'd', '']))).toBeNull()
    })
  })

  describe('Enter in an option', () => {
    it('moves to the next row, then adds one after the last', () => {
      const d = fill(['Jupiter', 'Mars'])
      expect(enterInOption(d, 0, false)).toEqual({ focus: 1 })
      expect(enterInOption(d, 1, false)).toBe('add')
    })

    it('submits from an empty row only when valid', () => {
      const d = addOption(fill(['Jupiter', 'Mars']))
      expect(enterInOption(d, 2, true)).toBe('submit')
      expect(enterInOption(d, 2, false)).toBe('none')
    })

    it('submits from the last row when 4 rows exist', () => {
      const d = fill(['a', 'b', 'c', 'd'])
      expect(enterInOption(d, 3, true)).toBe('submit')
      expect(enterInOption(d, 3, false)).toBe('none')
    })
  })
})

describe('late generation results', () => {
  const q = 'Which planet is largest?'
  const result = { answer: 'Jupiter', wrong: ['Saturn'] }

  it('fills the draft it was requested for', () => {
    const d = fill(['', 'Mars', ''])
    const sent = generateRequest(q, d)!
    expect(texts(applyGeneratedIfCurrent(sent, q, d, result)!)).toEqual(['Jupiter', 'Mars', 'Saturn'])
  })

  it('is dropped when the draft was replaced by a new empty one (Write cards after submit)', () => {
    const sent = generateRequest(q, fill(['Jupiter', 'Mars', '']))!
    expect(applyGeneratedIfCurrent(sent, '', newDraft(3), result)).toBeNull()
    // Same question kept but rows replaced: still not the draft that was sent.
    expect(applyGeneratedIfCurrent(sent, q, newDraft(3), result)).toBeNull()
  })

  it('is dropped when the question or rows changed while generating', () => {
    const d = fill(['', 'Mars', ''])
    const sent = generateRequest(q, d)!
    expect(applyGeneratedIfCurrent(sent, 'Which planet is smallest?', d, result)).toBeNull()
    expect(applyGeneratedIfCurrent(sent, q, setOptionText(d, 2, 'Venus'), result)).toBeNull()
  })

  it('is dropped when a saved card was reloaded with every row filled (card detail after save)', () => {
    const d = fill(['Jupiter', 'Mars', ''])
    const sent = generateRequest(q, d)!
    expect(applyGeneratedIfCurrent(sent, q, fill(['Jupiter', 'Mars']), result)).toBeNull()
  })
})

describe('reworkContext', () => {
  it('sends the trimmed question, the filled answer and wrong options, and the reason', () => {
    expect(reworkContext(' When did it end? ', fill(['', ' 1918 ', '']), 'Which war?')).toEqual({
      question: 'When did it end?',
      answer: null,
      wrong: ['1918'],
      reason: 'Which war?'
    })
    expect(reworkContext('Q?', fill(['A', 'B']), 'r').answer).toBe('A')
  })
})

