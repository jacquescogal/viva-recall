import { describe, expect, it } from 'vitest'
import { DEFAULT_FSRS_SETTINGS } from '@shared/types'
import { replayHistory } from '../../domain/replay'
import type { ExistingCards } from '../plan'
import { basic, card, contents } from './fixtures.test-helpers'
import { buildPackagePlan } from './plan'
import { preparePackageImport, type PackageSchedule } from './prepare'
import type { PackageReview } from './types'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 0, 5, 9)
const fsrs = { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.9 }
const note = (id: number, q: string) => ({ id, guid: `g${id}`, noteTypeId: basic.id, fields: [q, `A${id}`], tags: [] })
const reviews = (cardId: number, n: number, from = T0): PackageReview[] =>
  Array.from({ length: n }, (_, i) => ({ id: from + i * DAY, cardId, ease: i === 0 ? 1 : 3, type: i === 0 ? 0 : 1, time: 3000 }))

function planOf(n: number, perCard: number, existing: ExistingCards = { decks: [], questions: [] }) {
  const cards = Array.from({ length: n }, (_, i) => card(i + 1, 0))
  const c = contents({
    notes: cards.map((_, i) => note(i + 1, `Q${i + 1}`)),
    cards,
    reviews: cards.flatMap((x, i) => reviews(x.id, perCard, T0 + i * 1000))
  })
  return { plan: buildPackagePlan(c, {}, existing, new Map()), cards }
}
const schedule = (over: Partial<PackageSchedule> = {}): PackageSchedule => ({ fsrs, retentions: {}, history: true, ...over })

describe('preparePackageImport', () => {
  it('replays each card with its deck’s retention and stores the states as a chain', () => {
    const existing: ExistingCards = { decks: [{ id: 'd1', name: 'Default' }], questions: [] }
    const { plan } = planOf(1, 3, existing)
    const p = preparePackageImport(plan, schedule({ retentions: { d1: 0.8 } }))
    const c = p.cards[0]
    expect(c.deckId).toBe('d1')
    expect(c.retention).toBe(0.8)
    const expected = replayHistory(plan.cards[0].reviews, { ...fsrs, desiredRetention: 0.8 }, plan.schedulerVersion)
    expect(c.history!.states).toEqual([expected.entries[0].before, ...expected.entries.map((e) => e.after)].map((s) => JSON.stringify(s)))
    expect(c.history!.ratings).toEqual([1, 3, 3])
    expect(c.history!.due).toBe(expected.final!.due)
    expect(p).toMatchObject({ reviews: 3, reviewsDropped: 0, history: true, fsrs })
    expect('reviews' in c).toBe(false)
  })

  it('gives a new deck its parent’s retention, else the global one', () => {
    const existing: ExistingCards = { decks: [{ id: 'p', name: 'Default' }], questions: [] }
    const { plan } = planOf(1, 1, existing)
    plan.cards[0].deckId = null
    plan.cards[0].newDeck = { parentId: 'p', names: ['Child'] }
    expect(preparePackageImport(plan, schedule({ retentions: { p: 0.85 } })).cards[0].retention).toBe(0.85)
    plan.cards[0].newDeck = { parentId: null, names: ['Top'] }
    expect(preparePackageImport(plan, schedule({ retentions: { p: 0.85 } })).cards[0].retention).toBe(0.9)
  })

  it('prepares no history with history off, or for a card without answers', () => {
    const { plan } = planOf(2, 2)
    expect(preparePackageImport(plan, schedule({ history: false })).cards.map((c) => c.history)).toEqual([null, null])
    plan.cards[1].reviews = [{ id: T0, cardId: 0, ease: 0, type: 4, time: 0 }]
    const p = preparePackageImport(plan, schedule())
    expect(p.cards[1].history).toBeNull()
    expect(p.reviews).toBe(2)
  })

  it('keeps only the newest entries past the cap, each card a suffix, its schedule from the whole history', () => {
    // Card 1's reviews are a day ahead of card 2's at each step.
    const { plan } = planOf(2, 4)
    plan.cards[1].reviews = reviews(0, 4, T0 - DAY)
    const full = preparePackageImport(plan, schedule())
    const p = preparePackageImport(plan, schedule({ maxReviews: 5 }))
    expect(p.reviews).toBe(5)
    expect(p.reviewsDropped).toBe(3)
    const [a, b] = p.cards.map((c) => c.history!)
    expect(a.ratings).toHaveLength(3)
    expect(b.ratings).toHaveLength(2)
    expect(a.dropped + b.dropped).toBe(3)
    // Suffixes of the full chains, with the same final states.
    const [fa, fb] = full.cards.map((c) => c.history!)
    expect(a.states).toEqual(fa.states.slice(1))
    expect(b.states).toEqual(fb.states.slice(2))
    expect(a.due).toBe(fa.due)
    expect(b.due).toBe(fb.due)
    // A card whose entries are all left out keeps its final schedule.
    const none = preparePackageImport(plan, schedule({ maxReviews: 0 }))
    expect(none.cards[0].history).toMatchObject({ ratings: [], states: [fa.states.at(-1)], due: fa.due, dropped: 4 })
  })
})
