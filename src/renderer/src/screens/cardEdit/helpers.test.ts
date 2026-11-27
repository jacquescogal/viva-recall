import { describe, expect, it } from 'vitest'
import { clozeSavedMessage, sameTagSet } from '.'

describe('clozeSavedMessage', () => {
  it('names what a cloze note save added, updated and deleted', () => {
    expect(clozeSavedMessage({ added: [3], changed: [], removed: [] })).toBe('Saved: 1 card added.')
    expect(clozeSavedMessage({ added: [], changed: [1, 2], removed: [4] })).toBe('Saved: 2 cards updated, 1 card deleted.')
    expect(clozeSavedMessage({ added: [], changed: [], removed: [] })).toBe('Saved.')
  })
})

describe('sameTagSet', () => {
  it('compares tag lists as sets, case-insensitively', () => {
    expect(sameTagSet(['Bio', 'ch-4'], ['ch-4', 'bio', 'BIO'])).toBe(true)
    expect(sameTagSet(['bio'], ['bio', 'ch-4'])).toBe(false)
    expect(sameTagSet([], [])).toBe(true)
  })
})
