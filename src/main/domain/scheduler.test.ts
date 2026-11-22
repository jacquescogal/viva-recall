import { describe, expect, it } from 'vitest'
import { memoryRepo } from '../testing/helpers'
import { emptyState, Scheduler, step, type StoredFsrs } from './scheduler'

function setup() {
  const repo = memoryRepo()
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'q', 'a')
  repo.setCardStatus(card.id, 'ready')
  return { repo, card, s: new Scheduler(repo) }
}

const t0 = new Date('2026-01-01T09:00:00Z')
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000)

describe('Scheduler', () => {
  it('new card is due immediately', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    expect(repo.getFsrsState(card.id)!.due_at).toBe(t0.toISOString())
    expect(repo.dueCards([card.deck_id], t0.toISOString())).toHaveLength(1)
  })

  it('due queue excludes non-ready cards', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    repo.setCardStatus(card.id, 'needs_attention', 'x')
    expect(repo.dueCards([card.deck_id], t0.toISOString())).toHaveLength(0)
  })

  it('writes a log entry with before/after state', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 3, 'auto', null, t0)
    expect(log.source).toBe('auto')
    expect((log.state_before as StoredFsrs).reps).toBe(0)
    expect((log.state_after as StoredFsrs).reps).toBe(1)
  })

  it('override of the latest review equals applying the corrected rating originally', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 1, 'auto', null, t0)
    s.override(log.id, 3)
    const expected = step(emptyState(t0), 3, t0)
    expect(repo.getFsrsState(card.id)!.due_at).toBe(expected.due)
    const all = repo.listReviewLog(card.id, true)
    expect(all).toHaveLength(2)
    expect(all.find((e) => e.id === log.id)!.superseded_by).not.toBeNull()
  })

  it('override of an older review replays later reviews on top', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const first = s.apply(card.id, 1, 'auto', null, t0)
    s.apply(card.id, 3, 'auto', null, days(1))
    s.override(first.id, 3)

    let st = step(emptyState(t0), 3, t0)
    st = step(st, 3, days(1))
    expect(repo.getFsrsState(card.id)!.due_at).toBe(st.due)
    const live = repo.listReviewLog(card.id)
    expect(live.map((e) => e.rating)).toEqual([3, 3])
  })

  it('cannot override an entry twice', () => {
    const { card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 1, 'auto', null, t0)
    s.override(log.id, 3)
    expect(() => s.override(log.id, 4)).toThrow()
  })
})
