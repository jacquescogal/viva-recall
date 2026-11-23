import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { memoryRepo } from '../testing/helpers'

const t0 = new Date('2026-01-01T09:00:00Z')
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000)

function setup() {
  const repo = memoryRepo()
  const s = new Scheduler(repo)
  const bio = repo.createDeck('Biology')
  const chem = repo.createDeck('Chemistry')
  const card = (deckId: string) => {
    const c = repo.createCard(deckId, 'q', 'a')
    repo.setCardStatus(c.id, 'ready')
    s.ensureScheduled(c.id, t0)
    return c
  }
  return { repo, s, bio, chem, card }
}

describe('Repo.countedReviews', () => {
  it('counts a replacement but not the entry it replaced', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const good = s.apply(c.id, 3, 'auto', null, t0)
    const easy = s.override(good.id, 4, 'auto')
    const counted = repo.countedReviews([bio.id])
    expect(counted.map((e) => e.id)).toEqual([easy.id])
    expect(counted[0].rating).toBe(4)
  })

  it('still counts reviews retired by a schedule reset', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    for (let k = 0; k < 5; k++) s.apply(c.id, 3, 'auto', null, days(k))
    s.resetSchedule(c.id, days(6))
    expect(repo.countedReviews([bio.id])).toHaveLength(5)
    expect(repo.listReviewLog(c.id)).toHaveLength(0)
  })

  it('filters by deck and start time', () => {
    const { repo, s, bio, chem, card } = setup()
    const b = card(bio.id)
    const c = card(chem.id)
    s.apply(b.id, 3, 'auto', null, t0)
    s.apply(c.id, 3, 'auto', null, t0)
    s.apply(b.id, 3, 'auto', null, days(3))
    expect(repo.countedReviews([bio.id])).toHaveLength(2)
    expect(repo.countedReviews([bio.id, chem.id])).toHaveLength(3)
    expect(repo.countedReviews([bio.id], days(1).toISOString())).toHaveLength(1)
    expect(repo.countedReviews([])).toEqual([])
  })
})

describe('Repo.recentAnswerDurations', () => {
  it('returns timed counted reviews newest first, without double-counting replacements', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const a = s.apply(c.id, 3, 'auto', null, t0, 10_000)
    s.override(a.id, 4, 'auto')
    s.apply(c.id, 3, 'manual', null, days(1))
    s.apply(c.id, 3, 'manual', null, days(2), 30_000)
    expect(repo.recentAnswerDurations(50)).toEqual([30_000, 10_000])
  })
})

describe('Repo.readySchedules', () => {
  it('lists only ready cards in the decks', () => {
    const { repo, bio, chem, card } = setup()
    const b = card(bio.id)
    const other = card(bio.id)
    card(chem.id)
    repo.setCardStatus(other.id, 'needs_attention', 'x')
    expect(repo.readySchedules([bio.id]).map((r) => r.card_id)).toEqual([b.id])
  })
})
