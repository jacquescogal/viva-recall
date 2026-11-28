import { describe, expect, it } from 'vitest'
import type { CardVariant } from '@shared/types'
import { pickQuestion } from './variants'

/** Deterministic pseudo-random numbers in [0, 1). */
function seeded(seed = 7): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31
    return s / 2 ** 31
  }
}

const card = { id: 'c1', kind: 'free' as const, question: 'Why do rate hikes slow inflation?', use_variants: true }
const variant = (id: string, text: string, stale = false, cardId = 'c1'): CardVariant => ({
  id,
  card_id: cardId,
  text,
  prompt_version: 'v',
  source_question: card.question,
  source_answer: 'a',
  stale,
  stale_reason: stale ? 'edited' : null,
  created_at: '2026-11-28T00:00:00Z'
})
const fresh = variant('v1', 'How do higher interest rates cool prices?')
const stale = variant('v2', 'What makes rate rises curb inflation?', true)

/** Every question shown over `n` picks. */
const shownOver = (n: number, pick: (rng: () => number) => string): Set<string> => {
  const rng = seeded()
  return new Set(Array.from({ length: n }, () => pick(rng)))
}

describe('pickQuestion', () => {
  it('asks the original on a card’s first showing, without drawing a random number', () => {
    let draws = 0
    const rng = () => (draws++, 0.99)
    expect(pickQuestion(card, [fresh], true, rng)).toEqual({ question: card.question, variant: null })
    expect(draws).toBe(0)
  })

  it('asks only the original or a fresh variant, never a stale one', () => {
    const shown = shownOver(200, (rng) => pickQuestion(card, [fresh, stale], false, rng).question)
    expect(shown).toEqual(new Set([card.question, fresh.text]))
  })

  it('returns the variant it asked', () => {
    expect(pickQuestion(card, [fresh, stale], false, () => 0.9)).toEqual({ question: fresh.text, variant: fresh })
    expect(pickQuestion(card, [fresh, stale], false, () => 0.1)).toEqual({ question: card.question, variant: null })
  })

  it('picks the original and each fresh variant about equally often', () => {
    const second = variant('v3', 'What do interest rate rises do to inflation?')
    const rng = seeded(3)
    const counts = new Map<string, number>()
    for (let i = 0; i < 3000; i++) {
      const q = pickQuestion(card, [fresh, second], false, rng).question
      counts.set(q, (counts.get(q) ?? 0) + 1)
    }
    expect(counts.size).toBe(3)
    for (const n of counts.values()) expect(n).toBeGreaterThan(800)
  })

  it('asks the original with the setting off, for multiple choice, and with only stale variants', () => {
    const rng = () => 0.99
    expect(pickQuestion({ ...card, use_variants: false }, [fresh], false, rng).variant).toBeNull()
    expect(pickQuestion({ ...card, kind: 'mcq' }, [fresh], false, rng).variant).toBeNull()
    expect(pickQuestion(card, [stale], false, rng).variant).toBeNull()
    expect(pickQuestion(card, [], false, rng).variant).toBeNull()
  })

  it('ignores another card’s variants', () => {
    expect(pickQuestion(card, [variant('x', 'Other card?', false, 'c2')], false, () => 0.99).variant).toBeNull()
  })
})
