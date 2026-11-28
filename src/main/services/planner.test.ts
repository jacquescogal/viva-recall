import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from '../db/connection'
import { MIGRATIONS } from '../db/migrations'
import { Repo } from '../db/repo'
import { Scheduler } from '../domain/scheduler'
import { memoryRepo } from '../testing/helpers'
import { PlannerService } from './planner'
import { todayQueue } from './study'

const UTC8 = -480
// 12:00 on Sat 28 Nov 2026 at UTC+08:00.
const now = new Date('2026-11-28T04:00:00Z')
const limits = { newPerDay: 30, reviewsPerDay: 300 }

function seed() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const svc = new PlannerService(repo, () => now, () => limits)
  /** `n` ready new cards in the deck, due a day ago. */
  const add = (deckId: string, n: number) =>
    Array.from({ length: n }, () => {
      const c = repo.createCard(deckId, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      scheduler.ensureScheduled(c.id, new Date(now.getTime() - 86_400_000))
      return c.id
    })
  return { repo, scheduler, svc, add }
}

describe('deck exam date', () => {
  it('migration 25 leaves existing decks without an exam date', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id < 25))
    db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('bio', 'Biology', '2026-01-01')").run()
    migrate(db)
    expect(new Repo(db).getDeck('bio')).toMatchObject({ name: 'Biology', exam_date: null })
  })

  it('sets and clears a date; subdecks keep their own', () => {
    const { repo, svc } = seed()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    expect(repo.getDeck(bio.id)!.exam_date).toBeNull()
    expect(svc.setExamDate(bio.id, '2026-12-10').exam_date).toBe('2026-12-10')
    expect(repo.getDeck(cell.id)!.exam_date).toBeNull()
    expect(svc.setExamDate(bio.id, null).exam_date).toBeNull()
  })

  it('refuses a date that does not exist or is not a date, and an unknown deck', () => {
    const { repo, svc } = seed()
    const bio = repo.createDeck('Bio')
    svc.setExamDate(bio.id, '2026-12-10')
    for (const bad of ['2026-02-30', 'next week', '2026-1-5', '2026-13-01', ''])
      expect(() => svc.setExamDate(bio.id, bad)).toThrow(/calendar date/)
    expect(repo.getDeck(bio.id)!.exam_date).toBe('2026-12-10')
    expect(() => svc.setExamDate('nope', '2026-12-10')).toThrow(/No such deck/)
  })

  it('accepts a past date', () => {
    const { repo, svc } = seed()
    const bio = repo.createDeck('Bio')
    expect(svc.setExamDate(bio.id, '2020-01-01').exam_date).toBe('2020-01-01')
  })
})

describe('PlannerService.plan', () => {
  it('has no plan without an exam date', () => {
    const { repo, svc } = seed()
    const bio = repo.createDeck('Bio')
    expect(svc.plan(bio.id, UTC8)).toBeNull()
    expect(() => svc.plan('nope', UTC8)).toThrow(/No such deck/)
  })

  it('100 unstarted cards across a deck and its subdeck, exam in 12 days, 2-day buffer: 10 a day', () => {
    const { repo, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    add(bio.id, 40)
    add(cell.id, 60)
    svc.setExamDate(bio.id, '2026-12-10')
    expect(svc.plan(bio.id, UTC8)).toMatchObject({
      today: '2026-11-28',
      daysLeft: 12,
      cards: 100,
      unstarted: 100,
      neededNewPerDay: 10,
      suggestedNewPerDay: 10,
      currentNewPerDay: 30,
      meetsCurrentLimit: true
    })
  })

  it('does not count suspended cards, cards in archived subdecks or cards not ready', () => {
    const { repo, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    const old = repo.createDeck('Old', bio.id)
    const ids = add(bio.id, 100)
    repo.setSuspended(ids.slice(0, 20), 'user')
    add(old.id, 50)
    repo.setDeckState(old.id, 'archived')
    const pending = repo.createCard(bio.id, 'q', 'a')
    repo.setCardStatus(pending.id, 'needs_attention')
    svc.setExamDate(bio.id, '2026-12-10')
    expect(svc.plan(bio.id, UTC8)).toMatchObject({ cards: 80, unstarted: 80, neededNewPerDay: 8 })
  })

  it('counts new cards started today in the deck and its subdecks against today’s share', () => {
    const { repo, scheduler, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    const ids = [...add(bio.id, 50), ...add(cell.id, 50)]
    // 5 started today (local), 3 of them in Cell; one started yesterday local time doesn't count.
    for (const id of ids.slice(0, 2)) scheduler.apply(id, 3, 'manual', null, new Date('2026-11-28T01:00:00Z'))
    for (const id of ids.slice(50, 53)) scheduler.apply(id, 3, 'manual', null, new Date('2026-11-27T16:30:00Z'))
    scheduler.apply(ids[60], 3, 'manual', null, new Date('2026-11-27T15:59:00Z'))
    svc.setExamDate(bio.id, '2026-12-10')
    const p = svc.plan(bio.id, UTC8)!
    expect(p).toMatchObject({ unstarted: 94, newStartedToday: 5 })
    expect(p.neededNewPerDay).toBe(Math.ceil((94 + 5) / 10))
  })

  it('compares against the deck’s own override', () => {
    const { repo, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    add(bio.id, 100)
    repo.setDeckLimits(bio.id, { newPerDay: 5, reviewsPerDay: null })
    svc.setExamDate(bio.id, '2026-12-10')
    expect(svc.plan(bio.id, UTC8)).toMatchObject({ currentNewPerDay: 5, meetsCurrentLimit: false, suggestedNewPerDay: 10 })
  })

  it('takes the buffer from the request', () => {
    const { repo, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    add(bio.id, 120)
    svc.setExamDate(bio.id, '2026-12-10')
    expect(svc.plan(bio.id, UTC8, 0)).toMatchObject({ bufferDays: 0, neededNewPerDay: 10 })
  })

  it('changes no schedule and no study queue', () => {
    const { repo, scheduler, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    const ids = add(bio.id, 40)
    scheduler.apply(ids[0], 3, 'manual', null, new Date('2026-11-20T00:00:00Z'))
    const before = ids.map((id) => repo.getFsrsState(id))
    const queue = todayQueue(repo, [bio.id], now, UTC8, limits).items.map((i) => i.card.id)
    svc.setExamDate(bio.id, '2026-12-10')
    svc.plan(bio.id, UTC8)
    svc.setExamDate(bio.id, null)
    expect(ids.map((id) => repo.getFsrsState(id))).toEqual(before)
    expect(todayQueue(repo, [bio.id], now, UTC8, limits).items.map((i) => i.card.id)).toEqual(queue)
    expect(repo.getDeck(bio.id)).toMatchObject({ new_per_day: null, reviews_per_day: null })
  })
})

describe('PlannerService.apply', () => {
  it('sets the deck’s new-card limit to the suggestion, keeping its review limit, and the queue uses it', () => {
    const { repo, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    add(bio.id, 100)
    repo.setDeckLimits(bio.id, { newPerDay: null, reviewsPerDay: 100 })
    svc.setExamDate(bio.id, '2026-12-10')
    expect(todayQueue(repo, [bio.id], now, UTC8, limits).items).toHaveLength(30)
    const deck = svc.apply(bio.id, UTC8)
    expect(deck).toMatchObject({ new_per_day: 10, reviews_per_day: 100 })
    expect(repo.getDeck(bio.id)!.new_per_day).toBe(svc.plan(bio.id, UTC8)!.suggestedNewPerDay)
    const q = todayQueue(repo, [bio.id], now, UTC8, limits)
    expect(q.items).toHaveLength(10)
    expect(q.heldBack).toEqual({ new: 90, review: 0 })
  })

  it('is refused, changing nothing, with an exam today or passed, no date, or nothing to start', () => {
    const { repo, scheduler, svc, add } = seed()
    const bio = repo.createDeck('Bio')
    const ids = add(bio.id, 3)
    repo.setDeckLimits(bio.id, { newPerDay: 7, reviewsPerDay: null })
    expect(() => svc.apply(bio.id, UTC8)).toThrow(/no exam date/)
    svc.setExamDate(bio.id, '2026-11-28')
    expect(() => svc.apply(bio.id, UTC8)).toThrow(/not in the future/)
    svc.setExamDate(bio.id, '2026-11-01')
    expect(() => svc.apply(bio.id, UTC8)).toThrow(/not in the future/)
    svc.setExamDate(bio.id, '2026-12-10')
    for (const id of ids) scheduler.apply(id, 3, 'manual', null, new Date('2026-11-27T00:00:00Z'))
    expect(() => svc.apply(bio.id, UTC8)).toThrow(/has been started/)
    expect(repo.getDeck(bio.id)).toMatchObject({ new_per_day: 7, reviews_per_day: null })
  })
})
