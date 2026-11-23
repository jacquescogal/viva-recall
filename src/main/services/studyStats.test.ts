import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { memoryRepo } from '../testing/helpers'
import { StudyStatsService } from './studyStats'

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

describe('StudyStatsService.stats and dueNext', () => {
  it('due now counts only ready cards whose due time has passed', () => {
    const { svc, bio, chem } = seed()
    // Overdue bio ×2 and chem 01:00Z are past; 10:00Z and 15:00Z are later today.
    expect(svc.stats([bio.id, chem.id], UTC8).due).toBe(3)
    expect(svc.stats([bio.id], UTC8).due).toBe(2)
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
