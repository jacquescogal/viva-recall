import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { memoryRepo } from '../testing/helpers'
import { nextDueDate, StudyStatsService } from './studyStats'

const UTC8 = -480
const now = new Date('2026-11-23T04:00:00Z') // Mon 23 Nov, 12:00 at UTC+8

/** Two decks; each card's due date is forced to a given instant. */
function seed() {
  const repo = memoryRepo()
  const s = new Scheduler(repo)
  const bio = repo.createDeck('Biology')
  const chem = repo.createDeck('Chemistry')
  const add = (deckId: string, dueIso: string, status: 'ready' | 'needs_attention' = 'ready') => {
    const c = repo.createCard(deckId, 'q', 'a')
    repo.setCardStatus(c.id, status)
    s.ensureScheduled(c.id, now)
    const st = repo.getFsrsState(c.id)!
    repo.setFsrsState(c.id, st.state, dueIso)
    return c
  }
  // Today (overdue + later today): 3 bio, 2 chem
  add(bio.id, '2026-11-20T00:00:00Z')
  add(bio.id, '2026-11-22T23:00:00Z')
  add(bio.id, '2026-11-23T10:00:00Z')
  add(chem.id, '2026-11-23T01:00:00Z')
  add(chem.id, '2026-11-23T15:00:00Z')
  // Tomorrow (24th local): 1 bio
  add(bio.id, '2026-11-24T02:00:00Z')
  // Wed 26th local: 4 bio, 3 chem (20:00 UTC on the 25th is the 26th locally)
  for (let k = 0; k < 4; k++) add(bio.id, '2026-11-25T20:00:00Z')
  for (let k = 0; k < 3; k++) add(chem.id, '2026-11-26T05:00:00Z')
  // December: 2 bio
  add(bio.id, '2026-12-03T05:00:00Z')
  add(bio.id, '2026-12-03T06:00:00Z')
  // Not ready: never counted
  add(bio.id, '2026-11-20T00:00:00Z', 'needs_attention')
  return { repo, svc: new StudyStatsService(repo, () => now), bio, chem }
}

describe('StudyStatsService.forecast', () => {
  it('counts ready cards per local day, with overdue on today', () => {
    const { svc, bio, chem } = seed()
    const f = svc.forecast([bio.id, chem.id], '2026-11', UTC8)
    expect(f.today).toBe('2026-11-23')
    const day = (d: string) => f.days.find((x) => x.date === d)!
    expect(day('2026-11-23').count).toBe(5)
    expect(day('2026-11-24').count).toBe(1)
    expect(day('2026-11-25').count).toBe(0)
    expect(day('2026-11-26')).toEqual({ date: '2026-11-26', count: 7, byDeck: { [bio.id]: 4, [chem.id]: 3 } })
    expect(f.days).toHaveLength(30)
  })

  it('ahead counts are running totals, including earlier months', () => {
    const { svc, bio, chem } = seed()
    const nov = svc.forecast([bio.id, chem.id], '2026-11', UTC8)
    expect(nov.aheadCounts['2026-11-23']).toBe(5)
    expect(nov.aheadCounts['2026-11-25']).toBe(6)
    expect(nov.aheadCounts['2026-11-26']).toBe(13)
    const dec = svc.forecast([bio.id, chem.id], '2026-12', UTC8)
    expect(dec.aheadCounts['2026-12-01']).toBe(13)
    expect(dec.aheadCounts['2026-12-03']).toBe(15)
  })

  it('follows the deck selection', () => {
    const { svc, chem } = seed()
    const f = svc.forecast([chem.id], '2026-11', UTC8)
    expect(f.aheadCounts['2026-11-30']).toBe(5)
    expect(f.days.find((d) => d.date === '2026-11-26')!.byDeck).toEqual({ [chem.id]: 3 })
  })
})

describe('next due date', () => {
  it('nextDueDate picks the earliest date strictly after the given one', () => {
    expect(nextDueDate(['2027-02-18', '2026-11-24', '2026-12-03'], '2026-11-23')).toBe('2026-11-24')
    expect(nextDueDate(['2027-02-18', '2026-12-03'], '2026-12-31')).toBe('2027-02-18')
    expect(nextDueDate(['2026-12-31'], '2026-12-31')).toBeNull()
    expect(nextDueDate([], '2026-11-23')).toBeNull()
  })

  it('with nothing selected: after today in the current month, else from the start of the viewed month', () => {
    const { svc, bio, chem } = seed()
    expect(svc.forecast([bio.id, chem.id], '2026-11', UTC8).nextDue).toBe('2026-11-24')
    expect(svc.forecast([chem.id], '2026-11', UTC8).nextDue).toBe('2026-11-26')
    expect(svc.forecast([bio.id], '2026-11', UTC8).nextDue).toBe('2026-11-24')
    // A later month's own due days count: December's 3rd, not something after December.
    expect(svc.forecast([bio.id, chem.id], '2026-12', UTC8).nextDue).toBe('2026-12-03')
    expect(svc.forecast([bio.id, chem.id], '2027-01', UTC8).nextDue).toBeNull()
    // Viewing October-or-earlier is treated like the current month.
    expect(svc.forecast([chem.id], '2026-10', UTC8).nextDue).toBe('2026-11-26')
  })

  it('steps forward from the selected day, so pressing again moves on across months', () => {
    const { svc, bio, chem } = seed()
    const both = [bio.id, chem.id]
    // Today 23 Nov → 24th → 26th → December's 3rd → nothing.
    expect(svc.forecast(both, '2026-11', UTC8, null).nextDue).toBe('2026-11-24')
    expect(svc.forecast(both, '2026-11', UTC8, '2026-11-24').nextDue).toBe('2026-11-26')
    expect(svc.forecast(both, '2026-11', UTC8, '2026-11-26').nextDue).toBe('2026-12-03')
    expect(svc.forecast(both, '2026-12', UTC8, '2026-12-03').nextDue).toBeNull()
    // Selecting a day with nothing due still steps from it.
    expect(svc.forecast(both, '2026-11', UTC8, '2026-11-25').nextDue).toBe('2026-11-26')
    // A selection outside the viewed month, or before today, is ignored.
    expect(svc.forecast(both, '2026-12', UTC8, '2026-11-26').nextDue).toBe('2026-12-03')
    expect(svc.forecast(both, '2026-11', UTC8, '2026-11-20').nextDue).toBe('2026-11-24')
  })

  it('finds cards months away, in local dates', () => {
    const { repo, svc, bio } = seed()
    const s = new Scheduler(repo)
    const c = repo.createCard(bio.id, 'q', 'a')
    repo.setCardStatus(c.id, 'ready')
    s.ensureScheduled(c.id, now)
    // 18:00 UTC on 17 Feb is 02:00 on 18 Feb at UTC+8.
    repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, '2027-02-17T18:00:00Z')
    expect(svc.forecast([bio.id], '2026-12', UTC8, '2026-12-03').nextDue).toBe('2027-02-18')
    expect(svc.forecast([bio.id], '2027-01', UTC8).nextDue).toBe('2027-02-18')
    expect(svc.forecast([bio.id], '2027-02', UTC8).nextDue).toBe('2027-02-18')
    expect(svc.forecast([bio.id], '2027-02', UTC8, '2027-02-18').nextDue).toBeNull()
  })

  it('only counts decks the forecast counts', () => {
    const repo = memoryRepo()
    const s = new Scheduler(repo)
    const svc = new StudyStatsService(repo, () => now)
    const active = repo.createDeck('Active')
    const inactive = repo.createDeck('Inactive')
    const archived = repo.createDeck('Archived')
    const add = (deckId: string, dueIso: string) => {
      const c = repo.createCard(deckId, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      s.ensureScheduled(c.id, now)
      repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, dueIso)
    }
    add(active.id, '2026-11-20T00:00:00Z') // overdue: today only
    add(inactive.id, '2027-01-10T05:00:00Z')
    add(archived.id, '2026-12-03T05:00:00Z')
    repo.setDeckState(inactive.id, 'inactive')
    repo.setDeckState(archived.id, 'archived')
    expect(svc.forecast([], '2026-11', UTC8).nextDue).toBeNull()
    expect(svc.forecast([archived.id], '2026-11', UTC8).nextDue).toBeNull()
    // A chosen inactive deck counts in the forecast, so it counts here too.
    expect(svc.forecast([inactive.id], '2026-11', UTC8).nextDue).toBe('2027-01-10')
  })
})

describe('StudyStatsService.stats and dueNext', () => {
  it('due now counts only ready cards whose due time has passed', () => {
    const { svc, bio, chem } = seed()
    // Overdue bio ×2 and chem 01:00Z are past; 10:00Z and 15:00Z are later today.
    expect(svc.stats([bio.id, chem.id], UTC8).due).toBe(3)
    expect(svc.stats([bio.id], UTC8).due).toBe(2)
  })

  it('with fewer due cards than the daily limits, every due card is to study and nothing is held back', () => {
    const { svc, bio, chem } = seed()
    expect(svc.stats([bio.id, chem.id], UTC8)).toMatchObject({ due: 3, toStudy: 3, heldBack: { new: 0, review: 0 } })
    expect(svc.forecast([bio.id, chem.id], '2026-11', UTC8).todayHeldBack).toEqual({ new: 0, review: 0 })
  })

  it('held-back counts follow the configured limits and the deck selection', () => {
    const { repo, bio, chem } = seed()
    const svc = new StudyStatsService(repo, () => now, () => ({ newPerDay: 1, reviewsPerDay: 300 }))
    expect(svc.stats([bio.id, chem.id], UTC8)).toMatchObject({ due: 3, toStudy: 2, heldBack: { new: 1, review: 0 } })
    expect(svc.stats([chem.id], UTC8)).toMatchObject({ due: 1, toStudy: 1, heldBack: { new: 0, review: 0 } })
    expect(svc.forecast([bio.id], '2026-11', UTC8).todayHeldBack).toEqual({ new: 1, review: 0 })
  })

  it('a fresh DB has the fallback estimate and no progress data', () => {
    const { svc, bio } = seed()
    const st = svc.stats([bio.id], UTC8)
    expect(st.perCard).toEqual({ ms: 45_000, estimated: true })
    expect(st.retention.share).toBeNull()
    expect(st.maturity.mature).toBe(0)
  })

  it('due next: tomorrow and the next 7 days', () => {
    const { svc, bio, chem } = seed()
    expect(svc.dueNext([bio.id, chem.id], UTC8)).toEqual({ tomorrow: 1, week: 8 })
  })
})

describe('StudyStatsService with subdecks', () => {
  it('stats, forecast and due next for a parent deck include its subdecks', () => {
    const repo = memoryRepo()
    const s = new Scheduler(repo)
    const svc = new StudyStatsService(repo, () => now)
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const ready = (deckId: string) => {
      const c = repo.createCard(deckId, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      return c
    }
    // A card in B reviewed into the Review state, then reviewed 10 times in the last 30 days.
    const reviewed = ready(b.id)
    const t0 = new Date('2026-10-01T00:00:00Z')
    s.ensureScheduled(reviewed.id, t0)
    for (const d of [0, 1, 5]) s.apply(reviewed.id, 3, 'manual', null, new Date(t0.getTime() + d * 86_400_000))
    for (let k = 0; k < 10; k++) s.apply(reviewed.id, 3, 'manual', null, new Date(Date.UTC(2026, 10, 10 + k)))
    // Due tomorrow in B, and one due today in A.
    const tomorrow = ready(b.id)
    s.ensureScheduled(tomorrow.id, now)
    repo.setFsrsState(tomorrow.id, repo.getFsrsState(tomorrow.id)!.state, '2026-11-24T02:00:00Z')
    const today = ready(a.id)
    s.ensureScheduled(today.id, now)
    repo.setFsrsState(today.id, repo.getFsrsState(today.id)!.state, '2026-11-23T01:00:00Z')

    const st = svc.stats([a.id], UTC8)
    expect(st.retention.reviews).toBe(10)
    expect(st.retention.share).toBe(1)
    expect(st.due).toBe(1)
    expect(svc.stats([b.id], UTC8).retention.reviews).toBe(10)

    const f = svc.forecast([a.id], '2026-11', UTC8)
    expect(f.days.find((d) => d.date === '2026-11-24')).toEqual({ date: '2026-11-24', count: 1, byDeck: { [b.id]: 1 } })
    expect(f.days.find((d) => d.date === '2026-11-23')!.count).toBe(1)
    expect(svc.dueNext([a.id], UTC8).tomorrow).toBe(1)
  })
})

describe('deck states', () => {
  it('an empty selection covers only active decks; an inactive deck can still be chosen', () => {
    const { repo, svc, bio, chem } = seed()
    repo.setDeckState(chem.id, 'inactive')
    expect(svc.stats([], UTC8)).toEqual(svc.stats([bio.id], UTC8))
    expect(svc.forecast([], '2026-11', UTC8)).toEqual(svc.forecast([bio.id], '2026-11', UTC8))
    expect(svc.dueNext([], UTC8)).toEqual(svc.dueNext([bio.id], UTC8))
    expect(svc.stats([chem.id], UTC8).due).toBe(1)
    repo.setDeckState(chem.id, 'archived')
    expect(svc.stats([chem.id], UTC8).due).toBe(0)
  })
})

describe('StudyStatsService.history', () => {
  /** Decks with one card each; `log` writes counted review entries at local noon (UTC+8) on a date. */
  function history() {
    const repo = memoryRepo()
    const svc = new StudyStatsService(repo, () => now)
    const card = (deckId: string) => repo.createCard(deckId, 'q', 'a').id
    const log = (cardId: string, date: string, rating: 1 | 2 | 3 | 4 = 3) =>
      repo.appendReviewLog({ card_id: cardId, mark_id: null, rating, source: 'manual', state_before: null, state_after: null, reviewed_at: `${date}T04:00:00Z` })
    return { repo, svc, card, log }
  }

  it('heatmap, streak and per-deck retention for the selected decks', () => {
    const { repo, svc, card, log } = history()
    const bio = repo.createDeck('Biology')
    const sub = repo.createDeck('Cells', bio.id)
    const c = card(bio.id)
    const s = card(sub.id)
    for (let k = 0; k < 16; k++) log(c, '2026-11-2' + (k % 4)) // 20–23 Nov
    for (let k = 0; k < 4; k++) log(c, '2026-11-19', 1)
    log(s, '2026-11-23')
    log(c, '2026-06-10') // in the heatmap, outside the retention window
    const h = svc.history([bio.id], UTC8)
    expect(h.today).toBe('2026-11-23')
    expect(h.days[0].date).toBe('2026-06-01')
    expect(h.days.at(-1)).toEqual({ date: '2026-11-23', count: 5 })
    expect(h.days.find((d) => d.date === '2026-06-10')!.count).toBe(1)
    expect(h.streak).toEqual({ current: 5, longest: 5 })
    expect(h.decks).toEqual([
      { deckId: bio.id, reviews: 20, recalled: 16, share: 0.8 },
      { deckId: sub.id, reviews: 1, recalled: 1, share: null }
    ])
  })

  it('does not count superseded entries, only their replacements', () => {
    const { repo, svc, card, log } = history()
    const bio = repo.createDeck('Biology')
    const c = card(bio.id)
    const old = log(c, '2026-11-22', 1)
    const replacement = log(c, '2026-11-22', 3)
    repo.supersede(old.id, replacement.id)
    const h = svc.history([], UTC8)
    expect(h.days.find((d) => d.date === '2026-11-22')!.count).toBe(1)
    expect(h.decks).toEqual([{ deckId: bio.id, reviews: 1, recalled: 1, share: null }])
  })

  it('follows the forecast deck rules: archived decks are excluded', () => {
    const { repo, svc, card, log } = history()
    const active = repo.createDeck('Active')
    const inactive = repo.createDeck('Inactive')
    const archived = repo.createDeck('Archived')
    log(card(active.id), '2026-11-23')
    log(card(inactive.id), '2026-11-22')
    log(card(archived.id), '2026-11-21')
    repo.setDeckState(inactive.id, 'inactive')
    repo.setDeckState(archived.id, 'archived')
    const all = svc.history([], UTC8)
    expect(all.decks.map((d) => d.deckId)).toEqual([active.id])
    expect(all.streak.current).toBe(1)
    expect(all.days.reduce((a, d) => a + d.count, 0)).toBe(1)
    const none = svc.history([archived.id], UTC8)
    expect(none.decks).toEqual([])
    expect(none.streak).toEqual({ current: 0, longest: 0 })
    expect(none.days.every((d) => d.count === 0)).toBe(true)
    // A chosen inactive deck counts, as in the forecast.
    expect(svc.history([inactive.id], UTC8).decks.map((d) => d.deckId)).toEqual([inactive.id])
  })
})

describe('StudyStatsService.workload', () => {
  /** A deck with Review-state cards of the given stabilities and `fresh` new cards; all ready. */
  function world(stabilities: number[], fresh: number) {
    const repo = memoryRepo()
    const s = new Scheduler(repo)
    const deck = repo.createDeck('Biology')
    const card = () => {
      const c = repo.createCard(deck.id, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      s.ensureScheduled(c.id, now)
      return c.id
    }
    const reviews = stabilities.map((stability) => {
      const id = card()
      const st = repo.getFsrsState(id)!.state as Record<string, unknown>
      repo.setFsrsState(id, { ...st, state: 2, stability, reps: 5 }, '2026-12-01T00:00:00Z')
      return id
    })
    for (let k = 0; k < fresh; k++) card()
    return { repo, deck, reviews, svc: new StudyStatsService(repo, () => now) }
  }

  it('sums the Review-state cards at each retention and adds new cards at the daily limit', () => {
    const { svc, deck } = world([10, 100], 50)
    const w = svc.workload([deck.id], [0.9, 0.85, 0.95])
    expect(w.reviewCards).toBe(2)
    expect(w.newPerDay).toBe(30)
    expect(w.points.map((p) => p.retention)).toEqual([0.9, 0.85, 0.95])
    expect(w.points[0].reviewsPerDay).toBeCloseTo(30 + 1 / 10 + 1 / 100, 10)
    expect(w.points[1].reviewsPerDay).toBeCloseTo(30 + 1 / 16 + 1 / 164, 10)
    expect(w.points[2].reviewsPerDay).toBeCloseTo(30 + 1 / 5 + 1 / 46, 10)
  })

  it("new cards a day follow the deck's own limit and never exceed the new cards waiting", () => {
    const { repo, svc, deck } = world([], 5)
    expect(svc.workload([deck.id], [0.9]).newPerDay).toBe(5)
    repo.setDeckLimits(deck.id, { newPerDay: 2, reviewsPerDay: null })
    expect(svc.workload([deck.id], [0.9]).points).toEqual([{ retention: 0.9, reviewsPerDay: 2 }])
  })

  it('leaves suspended cards out; with no Review-state cards it is 0 reviews a day', () => {
    const { repo, svc, deck, reviews } = world([10], 0)
    repo.setSuspended(reviews, 'user')
    expect(svc.workload([], [0.85, 0.9, 0.95])).toEqual({
      reviewCards: 0,
      newPerDay: 0,
      points: [0.85, 0.9, 0.95].map((retention) => ({ retention, reviewsPerDay: 0 }))
    })
    expect(svc.workload([deck.id], [0.9]).reviewCards).toBe(0)
  })

  it('uses the configured maximum interval', () => {
    const repo = world([1000], 0).repo
    const svc = new StudyStatsService(repo, () => now, undefined, () => ({ desiredRetention: 0.9, maximumInterval: 10, enableFuzz: true }))
    expect(svc.workload([], [0.9]).points[0].reviewsPerDay).toBeCloseTo(1 / 10, 10)
  })
})
