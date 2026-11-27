import { describe, expect, it } from 'vitest'
import { admit, ancestry, DEFAULT_LIMITS, kindOfState, type Candidate, type LimitKind } from './limits'

const cards = (deckId: string, kind: LimitKind, n: number, prefix = deckId): Candidate[] =>
  Array.from({ length: n }, (_, k) => ({ cardId: `${prefix}-${kind}-${k}`, deckId, kind }))

const base = {
  parents: new Map<string, string | null>([
    ['bio', null],
    ['cell', 'bio'],
    ['chem', null]
  ]),
  overrides: new Map<string, { newPerDay: number | null; reviewsPerDay: number | null }>(),
  global: DEFAULT_LIMITS,
  doneToday: new Map<string, { new: number; review: number }>(),
  roots: null as Set<string> | null
}
const countBy = (cs: Candidate[], deckId: string, kind: LimitKind) => cs.filter((c) => c.deckId === deckId && c.kind === kind).length

describe('kindOfState', () => {
  it('maps FSRS states to limit kinds', () => {
    expect([0, 1, 2, 3, undefined].map(kindOfState)).toEqual(['new', 'learning', 'review', 'learning', 'learning'])
  })
})

describe('ancestry', () => {
  it('walks up to the top and stops on a cycle', () => {
    expect(ancestry('cell', base.parents)).toEqual(['cell', 'bio'])
    expect(ancestry('a', new Map([['a', 'b'], ['b', 'a']]))).toEqual(['a', 'b'])
  })
})

describe('admit', () => {
  it('caps new cards at the default and counts the rest as held back', () => {
    const r = admit({ ...base, candidates: cards('bio', 'new', 500) })
    expect(r.admitted).toHaveLength(30)
    expect(r.admitted[0].cardId).toBe('bio-new-0')
    expect(r.heldBack).toEqual({ new: 470, review: 0 })
  })

  it('limits reviews separately from new cards', () => {
    const r = admit({ ...base, candidates: [...cards('bio', 'review', 400), ...cards('bio', 'new', 50)] })
    expect(countBy(r.admitted, 'bio', 'review')).toBe(300)
    expect(countBy(r.admitted, 'bio', 'new')).toBe(30)
    expect(r.heldBack).toEqual({ new: 20, review: 100 })
  })

  it('always admits learning cards without using allowance', () => {
    const r = admit({
      ...base,
      global: { newPerDay: 0, reviewsPerDay: 0 },
      candidates: [...cards('bio', 'learning', 3), ...cards('bio', 'new', 2), ...cards('bio', 'review', 2)]
    })
    expect(r.admitted.map((c) => c.kind)).toEqual(['learning', 'learning', 'learning'])
    expect(r.heldBack).toEqual({ new: 2, review: 2 })
  })

  it('subtracts what was done today, including in subdecks', () => {
    const r = admit({ ...base, doneToday: new Map([['cell', { new: 20, review: 0 }]]), candidates: cards('bio', 'new', 50) })
    expect(r.admitted).toHaveLength(10)
  })

  it('a parent limit caps the parent and its subdecks together; other decks keep the default', () => {
    const r = admit({
      ...base,
      overrides: new Map([['bio', { newPerDay: 5, reviewsPerDay: null }]]),
      candidates: [...cards('cell', 'new', 10), ...cards('bio', 'new', 10), ...cards('chem', 'new', 40)]
    })
    expect(countBy(r.admitted, 'cell', 'new') + countBy(r.admitted, 'bio', 'new')).toBe(5)
    expect(countBy(r.admitted, 'chem', 'new')).toBe(30)
  })

  it('a subdeck limit applies inside its parent, which fills the rest from its other cards', () => {
    const r = admit({
      ...base,
      roots: new Set(['bio']),
      overrides: new Map([['cell', { newPerDay: 2, reviewsPerDay: null }]]),
      candidates: [...cards('cell', 'new', 10), ...cards('bio', 'new', 40)]
    })
    expect(countBy(r.admitted, 'cell', 'new')).toBe(2)
    expect(countBy(r.admitted, 'bio', 'new')).toBe(28)
  })

  it('gives each selected deck its own allowance', () => {
    const r = admit({ ...base, roots: new Set(['bio', 'chem']), candidates: [...cards('bio', 'new', 100), ...cards('chem', 'new', 100)] })
    expect(r.admitted).toHaveLength(60)
  })

  it('ignores limits above a selected subdeck', () => {
    const r = admit({
      ...base,
      roots: new Set(['cell']),
      overrides: new Map([['bio', { newPerDay: 5, reviewsPerDay: null }]]),
      candidates: cards('cell', 'new', 40)
    })
    expect(r.admitted).toHaveLength(30)
  })

  it('selecting a deck and its subdeck gives no extra allowance', () => {
    const r = admit({
      ...base,
      roots: new Set(['bio', 'cell']),
      overrides: new Map([['bio', { newPerDay: 5, reviewsPerDay: null }]]),
      candidates: [...cards('cell', 'new', 10), ...cards('bio', 'new', 10)]
    })
    expect(r.admitted).toHaveLength(5)
  })

  it('an override of 0 holds back every new card in the subtree', () => {
    const r = admit({ ...base, overrides: new Map([['bio', { newPerDay: 0, reviewsPerDay: null }]]), candidates: cards('cell', 'new', 3) })
    expect(r.admitted).toHaveLength(0)
    expect(r.heldBack.new).toBe(3)
  })
})
