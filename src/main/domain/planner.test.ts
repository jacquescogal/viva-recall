import { describe, expect, it } from 'vitest'
import { DAILY_LIMIT_MAX } from '@shared/types'
import { referencePlanExam } from '../testing/referencePlanner'
import { planExam, type PlanCard, type PlanInput } from './planner'
import { emptyState, step, type StoredFsrs } from './scheduler'

const DAY = 86_400_000
const UTC = 0
const UTC8 = -480
const UTC_5 = 300
// 12:00 UTC on Sat 28 Nov 2026.
const now = new Date('2026-11-28T12:00:00Z')

const fresh = (n: number, retention = 0.9): PlanCard[] =>
  Array.from({ length: n }, () => ({ state: emptyState(new Date('2026-11-01T00:00:00Z')), desiredRetention: retention }))

/** A card in the Review state, last reviewed at `last`, with the given stability, due at `due`. */
const known = (opts: { last: Date; stability: number; due: Date }, retention = 0.9): PlanCard => {
  const state: StoredFsrs = {
    ...emptyState(opts.last),
    state: 2,
    stability: opts.stability,
    difficulty: 5,
    reps: 4,
    scheduled_days: Math.round((opts.due.getTime() - opts.last.getTime()) / DAY),
    last_review: opts.last.toISOString(),
    due: opts.due.toISOString()
  }
  return { state, desiredRetention: retention }
}

const input = (over: Partial<PlanInput>): PlanInput => ({
  cards: [],
  now,
  tz: UTC,
  examDate: '2026-12-10',
  bufferDays: 2,
  currentNewPerDay: 30,
  newStartedToday: 0,
  maximumInterval: 36500,
  ...over
})

describe('planExam: new cards per day', () => {
  it('100 unstarted cards, exam in 12 days, 2-day buffer: 10 a day over 10 start days', () => {
    const p = planExam(input({ cards: fresh(100) }))
    expect(p).toMatchObject({
      today: '2026-11-28',
      status: 'upcoming',
      daysLeft: 12,
      cards: 100,
      unstarted: 100,
      startDays: 10,
      insideBuffer: false,
      neededNewPerDay: 10,
      suggestedNewPerDay: 10,
      currentNewPerDay: 30,
      meetsCurrentLimit: true
    })
  })

  it('rounds up', () => {
    expect(planExam(input({ cards: fresh(101) })).neededNewPerDay).toBe(11)
  })

  it('counts new cards started today against today’s share, as the daily limits do', () => {
    const p = planExam(input({ cards: fresh(95), newStartedToday: 5 }))
    expect(p.neededNewPerDay).toBe(10)
    expect(p.newStartedToday).toBe(5)
  })

  it('says when the current limit is too low', () => {
    const p = planExam(input({ cards: fresh(100), currentNewPerDay: 5 }))
    expect(p.suggestedNewPerDay).toBe(10)
    expect(p.meetsCurrentLimit).toBe(false)
  })

  it('meets a limit equal to the needed figure', () => {
    expect(planExam(input({ cards: fresh(100), currentNewPerDay: 10 })).meetsCurrentLimit).toBe(true)
  })

  it('inside the buffer every card starts today', () => {
    const p = planExam(input({ cards: fresh(40), examDate: '2026-11-30', bufferDays: 3 }))
    expect(p).toMatchObject({ daysLeft: 2, startDays: 1, insideBuffer: true, neededNewPerDay: 40, suggestedNewPerDay: 40 })
  })

  it('on the buffer edge there is one start day and it is inside the buffer', () => {
    const p = planExam(input({ cards: fresh(40), examDate: '2026-11-30', bufferDays: 2 }))
    expect(p).toMatchObject({ daysLeft: 2, startDays: 1, insideBuffer: true, neededNewPerDay: 40 })
    const q = planExam(input({ cards: fresh(40), examDate: '2026-12-01', bufferDays: 2 }))
    expect(q).toMatchObject({ daysLeft: 3, startDays: 1, insideBuffer: false, neededNewPerDay: 40 })
  })

  it('a zero buffer uses every day before the exam', () => {
    expect(planExam(input({ cards: fresh(120), bufferDays: 0 })).neededNewPerDay).toBe(10)
  })

  it('caps the needed figure at the highest daily limit', () => {
    const p = planExam(input({ cards: fresh(DAILY_LIMIT_MAX + 1), examDate: '2026-11-29' }))
    expect(p.neededNewPerDay).toBe(DAILY_LIMIT_MAX)
    expect(p.suggestedNewPerDay).toBe(DAILY_LIMIT_MAX)
  })

  it('with nothing left to start it needs 0 and suggests nothing', () => {
    const cards = [known({ last: now, stability: 30, due: new Date(now.getTime() + 30 * DAY) })]
    const p = planExam(input({ cards, newStartedToday: 4 }))
    expect(p).toMatchObject({ unstarted: 0, neededNewPerDay: 0, suggestedNewPerDay: null, meetsCurrentLimit: true })
  })
})

describe('planExam: days left in local days', () => {
  it('exam today: no needed figure, no suggestion, no reviews', () => {
    const p = planExam(input({ cards: fresh(10), examDate: '2026-11-28' }))
    expect(p).toMatchObject({
      status: 'today',
      daysLeft: 0,
      startDays: 0,
      neededNewPerDay: null,
      suggestedNewPerDay: null,
      meetsCurrentLimit: null,
      expectedReviewsPerDay: null
    })
  })

  it('exam passed: negative days left and no suggestion', () => {
    const p = planExam(input({ cards: fresh(10), examDate: '2026-11-25' }))
    expect(p).toMatchObject({ status: 'passed', daysLeft: -3, suggestedNewPerDay: null, neededNewPerDay: null })
  })

  it('late evening at UTC−05:00 is still the local day, though UTC is the next', () => {
    // 23:30 on 28 Nov at UTC−05:00.
    const p = planExam(input({ cards: fresh(100), now: new Date('2026-11-29T04:30:00Z'), tz: UTC_5 }))
    expect(p).toMatchObject({ today: '2026-11-28', daysLeft: 12, neededNewPerDay: 10 })
  })

  it('just after local midnight at UTC+08:00 is the next local day, though UTC is not', () => {
    // 00:10 on 29 Nov at UTC+08:00.
    const p = planExam(input({ cards: fresh(99), now: new Date('2026-11-28T16:10:00Z'), tz: UTC8 }))
    expect(p).toMatchObject({ today: '2026-11-29', daysLeft: 11, startDays: 9, neededNewPerDay: 11 })
  })

  it('the exam turns from tomorrow to today at local midnight', () => {
    const before = planExam(input({ examDate: '2026-11-29', now: new Date('2026-11-28T15:59:59.999Z'), tz: UTC8 }))
    const after = planExam(input({ examDate: '2026-11-29', now: new Date('2026-11-28T16:00:00.000Z'), tz: UTC8 }))
    expect([before.status, before.daysLeft]).toEqual(['upcoming', 1])
    expect([after.status, after.daysLeft]).toEqual(['today', 0])
  })
})

describe('planExam: expected reviews per day', () => {
  it('shows each new card at least once on the day it starts', () => {
    const p = planExam(input({ cards: fresh(100) }))
    expect(p.expectedReviewsPerDay).toBeGreaterThanOrEqual(100 / 12)
    // Day one alone shows 10 new cards (and their learning steps).
    const one = planExam(input({ cards: fresh(100), examDate: '2026-11-29', bufferDays: 0 }))
    expect(one.expectedReviewsPerDay).toBeGreaterThanOrEqual(100)
  })

  it('today’s share is what is left after the new cards started today', () => {
    // One day: needed = 10 + 5 started = 15, so 10 are started in the projection, never 15.
    const a = planExam(input({ cards: fresh(10), examDate: '2026-11-29', bufferDays: 0, newStartedToday: 5 }))
    const b = planExam(input({ cards: fresh(10), examDate: '2026-11-29', bufferDays: 0 }))
    expect(a.neededNewPerDay).toBe(15)
    expect(a.expectedReviewsPerDay).toBe(b.expectedReviewsPerDay)
    // Two days, 10 started today: needed = ceil(20 / 2) = 10, all used up today, so all 10 start tomorrow.
    const c = planExam(input({ cards: fresh(10), examDate: '2026-11-30', bufferDays: 0, newStartedToday: 10 }))
    const d = planExam(input({ cards: fresh(10), examDate: '2026-11-29', bufferDays: 0 }))
    expect(c.neededNewPerDay).toBe(10)
    expect(c.expectedReviewsPerDay).toBe(d.expectedReviewsPerDay! / 2)
  })

  it('counts a review card due by the end of a local day on that day, and not one due a minute later', () => {
    // Exam tomorrow at UTC+08:00, so only today is projected.
    const last = new Date('2026-11-01T00:00:00Z')
    const at = (iso: string) => planExam(input({ cards: [known({ last, stability: 20, due: new Date(iso) })], examDate: '2026-11-30', now: new Date('2026-11-29T02:00:00Z'), tz: UTC8 }))
    // Local today is 29 Nov (02:00Z = 10:00 local); its last minute is 15:59Z.
    expect(at('2026-11-29T15:59:00Z').expectedReviewsPerDay).toBe(1)
    expect(at('2026-11-29T16:01:00Z').expectedReviewsPerDay).toBe(0)
    // Overdue cards are shown today.
    expect(at('2026-11-20T00:00:00Z').expectedReviewsPerDay).toBe(1)
  })

  it('a higher desired retention means more reviews', () => {
    const plan = (r: number) => planExam(input({ cards: fresh(50, r), examDate: '2027-02-28', bufferDays: 30 })).expectedReviewsPerDay!
    expect(plan(0.97)).toBeGreaterThan(plan(0.7))
  })

  it('is deterministic and leaves its input alone', () => {
    const cards = [...fresh(30), known({ last: new Date('2026-11-20T00:00:00Z'), stability: 10, due: new Date('2026-11-30T00:00:00Z') })]
    const snapshot = JSON.stringify(cards)
    const a = planExam(input({ cards, tz: UTC8 }))
    const b = planExam(input({ cards, tz: UTC8 }))
    expect(a).toEqual(b)
    expect(JSON.stringify(cards)).toBe(snapshot)
  })

  it('a far-off exam still plans, its reviews a day averaged over the projected days', () => {
    const p = planExam(input({ cards: fresh(20), examDate: '2040-01-01' }))
    expect(p.status).toBe('upcoming')
    expect(p.expectedReviewsPerDay).toBeGreaterThan(0)
    expect(p.expectedReviewsPerDay).toBeLessThan(1)
  })
})

describe('planExam: predicted recall on exam day', () => {
  it('well-known cards are above the desired retention, at most 1', () => {
    const cards = Array.from({ length: 5 }, () => known({ last: now, stability: 100, due: new Date(now.getTime() + 100 * DAY) }))
    const p = planExam(input({ cards, examDate: '2026-12-01' }))
    expect(p.predictedRecall).toBeGreaterThan(0.9)
    expect(p.predictedRecall).toBeLessThanOrEqual(1)
  })

  it('an exam today with half the cards never started is at most one half', () => {
    const cards = [...fresh(3), ...Array.from({ length: 3 }, () => known({ last: now, stability: 50, due: new Date(now.getTime() + 50 * DAY) }))]
    const p = planExam(input({ cards, examDate: '2026-11-28' }))
    expect(p.predictedRecall).toBeGreaterThan(0)
    expect(p.predictedRecall).toBeLessThanOrEqual(0.5)
  })

  it('every card started in time gives a recall near the desired retention or better', () => {
    const p = planExam(input({ cards: fresh(100) }))
    expect(p.predictedRecall).toBeGreaterThan(0.8)
  })

  it('no cards: no predicted recall', () => {
    expect(planExam(input({ cards: [] })).predictedRecall).toBeNull()
    expect(planExam(input({ cards: [], examDate: '2026-11-20' })).predictedRecall).toBeNull()
  })
})

/**
 * A mixed deck, the same for the same seed: new cards, review cards with varied stability, difficulty, last review and
 * due times (some overdue, some sharing a schedule), a few cards in learning and in relearning, and two desired
 * retentions.
 */
function mixedDeck(n: number, seed: number): PlanCard[] {
  let x = seed
  const rnd = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const out: PlanCard[] = []
  for (let i = 0; i < n; i++) {
    const retention = rnd() < 0.3 ? 0.85 : 0.9
    const kind = rnd()
    if (kind < 0.5) out.push({ state: emptyState(new Date('2026-10-01T00:00:00Z')), desiredRetention: retention })
    else if (kind < 0.53) {
      // Learning: rated Good once a few minutes ago.
      const at = new Date(now.getTime() - Math.floor(rnd() * 600_000))
      out.push({ state: step(emptyState(at), 3, at, { desiredRetention: retention, maximumInterval: 36500, enableFuzz: false }), desiredRetention: retention })
    } else if (kind < 0.56) {
      // Relearning: a review card that lapsed (rated Again) a little while ago.
      const last = new Date(now.getTime() - Math.floor((1 + rnd() * 20) * DAY))
      const lapsed = known({ last, stability: 2 + rnd() * 50, due: new Date(now.getTime() - Math.floor(rnd() * DAY)) }, retention)
      const at = new Date(now.getTime() - Math.floor(rnd() * 3_600_000))
      out.push({ state: step(lapsed.state, 1, at, { desiredRetention: retention, maximumInterval: 36500, enableFuzz: false }), desiredRetention: retention })
    } else if (kind < 0.59 && out.length) {
      // A copy of an earlier card's schedule (imported cards often share one).
      out.push({ ...out[Math.floor(rnd() * out.length)] })
    } else {
      const stability = 0.5 + rnd() * 200
      const ivl = Math.max(1, Math.round(stability * (0.5 + rnd())))
      const last = new Date(now.getTime() - Math.floor(rnd() * ivl * 1.3 * DAY))
      out.push(known({ last, stability, due: new Date(last.getTime() + ivl * DAY + Math.floor(rnd() * DAY)) }, retention))
      out[out.length - 1].state.difficulty = 1 + rnd() * 9
    }
  }
  return out
}

describe('planExam: grouped projection', () => {
  it('gives the same plan as projecting every card on its own through the scheduler', () => {
    const cases: Partial<PlanInput>[] = [
      { examDate: '2026-12-10' },
      { examDate: '2027-03-01', tz: UTC8, bufferDays: 5 },
      { examDate: '2027-11-28', tz: UTC_5, newStartedToday: 7, now: new Date('2026-11-29T04:30:00Z') },
      { examDate: '2026-11-30', bufferDays: 3 },
      { examDate: '2026-11-28' },
      { examDate: '2026-10-01' },
      // A small maximum interval, so the cap cuts most Good intervals back.
      { examDate: '2027-06-01', maximumInterval: 7 },
      { examDate: '2027-02-15', maximumInterval: 30, tz: UTC8, bufferDays: 10 },
      // Beyond the 3650-day projection: reviews a day over the projected days, recall at the exam itself.
      { examDate: '2037-06-01', tz: UTC_5 }
    ]
    for (const [i, c] of cases.entries()) {
      const cards = mixedDeck(3000, 7 + i)
      expect(cards.some((x) => x.state.state === 3)).toBe(true)
      const fast = planExam(input({ ...c, cards }))
      const slow = referencePlanExam(input({ ...c, cards }))
      const { predictedRecall, expectedReviewsPerDay, ...rest } = fast
      const { predictedRecall: slowRecall, expectedReviewsPerDay: slowReviews, ...slowRest } = slow
      expect(rest).toEqual(slowRest)
      expect(expectedReviewsPerDay).toBe(slowReviews)
      // Same terms, summed in another order.
      expect(predictedRecall).toBeCloseTo(slowRecall!, 10)
    }
  })

  it('plans 50,000 cards for an exam a year out well within a main-process call', () => {
    const cards = mixedDeck(50_000, 42)
    // CPU time, not wall time: other processes competing for the CPU (several full suites at once) stretch wall time
    // unevenly between the two runs, enough to make the fast one look less than 3x faster.
    const time = (fn: () => unknown): number => {
      const t = process.cpuUsage()
      fn()
      const { user, system } = process.cpuUsage(t)
      return (user + system) / 1000
    }
    let p = planExam(input({ cards, examDate: '2027-11-28' }))
    const fast = time(() => (p = planExam(input({ cards, examDate: '2027-11-28' }))))
    const slow = time(() => referencePlanExam(input({ cards, examDate: '2027-11-28' })))
    // Measured in CPU time: about 275 ms against about 1.6 s for the per-card reference (about 6x), alone and with four
    // full suites running at once (load average 16 on 4 cores) alike. Compared with the reference rather than a fixed
    // budget, so a slower machine slows both alike; a per-card plan would be no faster than the reference.
    expect(fast * 3).toBeLessThan(slow)
    expect(p.status).toBe('upcoming')
    expect(p.expectedReviewsPerDay).toBeGreaterThan(0)
  })
})
