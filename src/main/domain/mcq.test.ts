import { describe, expect, it } from 'vitest'
import { isOption, markChoice, shuffleOptions } from './mcq'

const mcq = { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 }

describe('markChoice', () => {
  it('correct option: verdict correct, rating Good', () => {
    expect(markChoice(mcq, 'Jupiter')).toMatchObject({ verdict: 'correct', rating: 3, chosen: 2, correct: 2 })
  })

  it('wrong option: verdict wrong, rating Again, reason names the correct option', () => {
    const m = markChoice(mcq, 'Mars')
    expect(m).toMatchObject({ verdict: 'wrong', rating: 1, chosen: 0, correct: 2 })
    expect(m.reason).toContain('Jupiter')
  })

  it('identifies the option ignoring case and surrounding spaces', () => {
    expect(markChoice(mcq, '  jupiter ').verdict).toBe('correct')
  })

  it('refuses an option the card does not have', () => {
    expect(() => markChoice(mcq, 'Saturn')).toThrow(/no longer on this card/)
  })
})

describe('isOption', () => {
  it('matches an option ignoring case and surrounding spaces', () => {
    expect(isOption(mcq, 'Venus')).toBe(true)
    expect(isOption(mcq, ' venus  ')).toBe(true)
    expect(isOption(mcq, 'Saturn')).toBe(false)
    expect(isOption(mcq, '')).toBe(false)
  })
})

describe('shuffleOptions', () => {
  it('returns a permutation and leaves the input alone', () => {
    const input = ['a', 'b', 'c', 'd']
    const out = shuffleOptions(input)
    expect([...out].sort()).toEqual(input)
    expect(input).toEqual(['a', 'b', 'c', 'd'])
  })

  it('follows the random source', () => {
    expect(shuffleOptions(['a', 'b', 'c'], () => 0)).toEqual(['b', 'c', 'a'])
    expect(shuffleOptions(['a', 'b', 'c'], () => 0.999)).toEqual(['a', 'b', 'c'])
  })
})
