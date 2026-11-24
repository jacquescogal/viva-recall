import { describe, expect, it } from 'vitest'
import { validateMcq } from './mcq'

const opts = (texts: string[], correct: number[] = [0]) => texts.map((text, i) => ({ text, correct: correct.includes(i) }))

describe('validateMcq', () => {
  it('accepts 2 to 8 distinct options with one correct, trimmed', () => {
    expect(validateMcq(' Largest planet? ', opts([' Mars', 'Venus ', 'Jupiter'], [2]))).toEqual({
      ok: true,
      value: { question: 'Largest planet?', mcq: { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 } }
    })
    expect(validateMcq('q', opts(['a', 'b'])).ok).toBe(true)
    expect(validateMcq('q', opts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])).ok).toBe(true)
  })

  it('needs at least 2 and at most 8 options', () => {
    expect(validateMcq('q', opts(['a']))).toEqual({ ok: false, errors: ['A multiple-choice question needs at least 2 options'] })
    expect(validateMcq('q', opts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']))).toEqual({
      ok: false,
      errors: ['A multiple-choice question can have at most 8 options']
    })
  })

  it('needs exactly one correct option', () => {
    expect(validateMcq('q', opts(['a', 'b', 'c'], [0, 2]))).toEqual({ ok: false, errors: ['Mark exactly one option as correct'] })
    expect(validateMcq('q', opts(['a', 'b'], []))).toEqual({ ok: false, errors: ['Mark exactly one option as correct'] })
  })

  it('rejects duplicates ignoring case and spaces, naming the option once', () => {
    expect(validateMcq('q', opts(['Mars', ' mars ', 'MARS', 'Venus']))).toEqual({ ok: false, errors: ['“mars” is listed more than once'] })
  })

  it('rejects blank options and a blank question', () => {
    expect(validateMcq('  ', opts(['a', '  ']))).toEqual({ ok: false, errors: ['Write a question', 'Options can’t be blank'] })
  })
})
