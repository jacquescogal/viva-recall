import { monthDays } from '@shared/dates'
import type { Grade, RatingSource, ReviewLogRow } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FSRS_SETTINGS, fsrsFor } from './scheduler'
import {
  bucketByLocalDate,
  deckRetention,
  HISTORY_MONTHS,
  historyDays,
  FALLBACK_MS_PER_CARD,
  lastDays,
  localDate,
  localDayEndIso,
  maturity,
  perCardTime,
  retention,
  workloadEstimate,
  reviewHeatmap,
  streaks
} from './stats'

const UTC8 = -480
const now = new Date('2026-11-23T04:00:00Z') // 12:00 in UTC+8

let n = 0
function entry(o: {
  at: string
  rating?: Grade
  source?: RatingSource
  stateBefore?: number
  stabilityAfter?: number
  card?: string
}): ReviewLogRow {
  return {
    id: `l${n++}`,
    card_id: o.card ?? 'c',
    mark_id: null,
    rating: o.rating ?? 3,
    source: o.source ?? 'auto',
    state_before: { state: o.stateBefore ?? 2 },
    state_after: { state: 2, stability: o.stabilityAfter ?? 5 },
    reviewed_at: o.at,
    superseded_by: null,
    answer_ms: null,
    undone_at: null
  }
}

describe('local dates', () => {
  it('a card due at 20:00 UTC on 25 Nov falls on 26 Nov at UTC+8', () => {
    expect(localDate('2026-11-25T20:00:00Z', UTC8)).toBe('2026-11-26')
    expect(localDate('2026-11-25T20:00:00Z', 0)).toBe('2026-11-25')
  })
  it('end of a local day', () => {
    expect(localDayEndIso('2026-11-26', UTC8)).toBe('2026-11-26T15:59:59.999Z')
  })
  it('window of the last 30 days ends today', () => {
    const d = lastDays(now, UTC8)
    expect(d).toHaveLength(30)
    expect(d[29]).toBe('2026-11-23')
    expect(d[0]).toBe('2026-10-25')
  })
  it('month days', () => {
    expect(monthDays('2026-02')).toHaveLength(28)
    expect(monthDays('2026-11')[29]).toBe('2026-11-30')
  })
})

describe('perCardTime', () => {
  it('falls back to 45 s below 20 timed answers', () => {
    expect(perCardTime(Array(5).fill(10_000))).toEqual({ ms: FALLBACK_MS_PER_CARD, estimated: true })
    expect(perCardTime(Array(19).fill(10_000)).estimated).toBe(true)
  })
  it('uses the median of the latest 50', () => {
    const latest = Array(50).fill(45_000)
    latest[0] = 600_000 // a walk-away barely moves the median
    const older = Array(100).fill(5_000)
    expect(perCardTime([...latest, ...older])).toEqual({ ms: 45_000, estimated: false })
  })
  it('averages the two middle values for an even count', () => {
    expect(perCardTime([...Array(10).fill(10_000), ...Array(10).fill(20_000)]).ms).toBe(15_000)
  })
})

describe('retention', () => {
  it('counts recalled share and auto-marked share', () => {
    const at = '2026-11-20T03:00:00Z'
    const entries = [
      ...Array.from({ length: 30 }, (_, k) => entry({ at, rating: 3, source: k < 26 ? 'auto' : 'manual' })),
      ...Array.from({ length: 10 }, (_, k) => entry({ at, rating: 1, source: k < 6 ? 'auto' : 'self_rated_unsure' }))
    ]
    const r = retention(entries, now, UTC8)
    expect(r.reviews).toBe(40)
    expect(r.share).toBe(0.75)
    expect(r.autoShare).toBe(0.8)
    expect(r.daily.find((d) => d.date === '2026-11-20')).toEqual({ date: '2026-11-20', reviews: 40, recalled: 30 })
  })
  it('Hard counts as recalled', () => {
    const r = retention(Array.from({ length: 10 }, () => entry({ at: '2026-11-22T00:00:00Z', rating: 2 })), now, UTC8)
    expect(r.share).toBe(1)
  })
  it('excludes new and learning reviews', () => {
    const at = '2026-11-22T00:00:00Z'
    const entries = [
      ...Array.from({ length: 10 }, () => entry({ at, stateBefore: 2 })),
      entry({ at, stateBefore: 0, rating: 1 }),
      entry({ at, stateBefore: 1, rating: 1 })
    ]
    expect(retention(entries, now, UTC8).reviews).toBe(10)
  })
  it('excludes reviews outside the 30-day window', () => {
    const entries = Array.from({ length: 12 }, () => entry({ at: '2026-10-01T00:00:00Z' }))
    expect(retention(entries, now, UTC8).reviews).toBe(0)
  })
  it('reports not enough data below 10 reviews', () => {
    const r = retention(Array.from({ length: 6 }, () => entry({ at: '2026-11-22T00:00:00Z' })), now, UTC8)
    expect(r.reviews).toBe(6)
    expect(r.share).toBeNull()
  })
})

describe('maturity', () => {
  it('a card that crosses 21 days of stability is mature from that day', () => {
    const history = [
      entry({ card: 'a', at: '2026-11-10T02:00:00Z', stabilityAfter: 15 }),
      entry({ card: 'a', at: '2026-11-18T02:00:00Z', stabilityAfter: 30 })
    ]
    const m = maturity([{ card_id: 'a', state: { reps: 2, stability: 30 } }], history, now, UTC8)
    expect(m.mature).toBe(1)
    const on = (d: string) => m.daily.find((x) => x.date === d)!.mature
    expect(on('2026-11-17')).toBe(0)
    expect(on('2026-11-18')).toBe(1)
    expect(on('2026-11-23')).toBe(1)
  })
  it('cards never reviewed, or reset with no reviews since, are not mature', () => {
    const m = maturity(
      [
        { card_id: 'new', state: { reps: 0, stability: 0 } },
        { card_id: 'reset', state: { reps: 0, stability: 0 } }
      ],
      [],
      now,
      UTC8
    )
    expect(m.mature).toBe(0)
    expect(m.daily.every((d) => d.mature === 0)).toBe(true)
  })
})

describe('bucketByLocalDate', () => {
  it('puts overdue cards on today, and buckets by local date', () => {
    const rows = [
      ...Array.from({ length: 5 }, () => ({ due_at: '2026-11-22T01:00:00Z', deck_id: 'bio' })), // yesterday
      ...Array.from({ length: 7 }, () => ({ due_at: '2026-11-23T10:00:00Z', deck_id: 'chem' })), // later today (18:00 local)
      { due_at: '2026-11-25T20:00:00Z', deck_id: 'bio' } // 26 Nov local
    ]
    const b = bucketByLocalDate(rows, now, UTC8)
    expect(b.get('2026-11-23')).toEqual({ date: '2026-11-23', count: 12, byDeck: { bio: 5, chem: 7 } })
    expect(b.get('2026-11-26')!.count).toBe(1)
    expect(b.has('2026-11-25')).toBe(false)
  })
})

describe('study history', () => {
  const at = (date: string, time = '12:00:00') => ({ reviewed_at: `${date}T${time}Z`, rating: 3 })
  /** A review at local noon (UTC+8) on each date. */
  const onDays = (...dates: string[]) => dates.map((d) => at(d, '04:00:00'))

  it('the heatmap window is the current month and the 5 before it, through today', () => {
    const d = historyDays(now, UTC8) // Monday 23 Nov
    expect(d[0]).toBe('2026-06-01')
    expect(d[d.length - 1]).toBe('2026-11-23')
    expect(d).toHaveLength(30 + 31 + 31 + 30 + 31 + 23)
    expect(new Set(d.map((x) => x.slice(0, 7))).size).toBe(HISTORY_MONTHS)
    // Across a year end: 1 Aug 2026 – 2 Jan 2027.
    const jan = historyDays(new Date('2027-01-02T04:00:00Z'), UTC8)
    expect(jan[0]).toBe('2026-08-01')
    expect(jan.at(-1)).toBe('2027-01-02')
    // Late on 30 Nov UTC is already 1 Dec at UTC+8: the window moves to July.
    const dec = historyDays(new Date('2026-11-30T20:00:00Z'), UTC8)
    expect(dec[0]).toBe('2026-07-01')
    expect(dec.at(-1)).toBe('2026-12-01')
  })

  it('buckets reviews by local date and ignores days outside the window', () => {
    const h = reviewHeatmap(
      [
        at('2026-11-22', '20:00:00'), // 04:00 on 23 Nov local
        at('2026-11-23', '01:00:00'),
        at('2026-11-23', '03:00:00'),
        at('2026-11-22', '15:00:00'), // 23:00 on 22 Nov local
        at('2026-07-15'),
        at('2026-05-31') // before the window
      ],
      now,
      UTC8
    )
    const count = (d: string) => h.find((x) => x.date === d)?.count
    expect(count('2026-11-23')).toBe(3)
    expect(count('2026-11-22')).toBe(1)
    expect(count('2026-07-15')).toBe(1)
    expect(count('2026-05-31')).toBeUndefined()
    expect(h.reduce((a, d) => a + d.count, 0)).toBe(5)
  })

  it('current streak counts back from today', () => {
    const s = streaks(onDays('2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'), now, UTC8)
    expect(s).toEqual({ current: 5, longest: 5 })
  })

  it('no review yet today does not break the streak until today ends', () => {
    const e = onDays('2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22')
    expect(streaks(e, now, UTC8).current).toBe(5)
    // 23:59 on 23 Nov local: still counting from yesterday.
    expect(streaks(e, new Date('2026-11-23T15:59:00Z'), UTC8).current).toBe(5)
    // Once 24 Nov starts locally, the streak is broken.
    expect(streaks(e, new Date('2026-11-23T16:00:00Z'), UTC8)).toEqual({ current: 0, longest: 5 })
  })

  it('streak days are local days', () => {
    // 20:00 UTC on 21 Nov is 22 Nov at UTC+8; at UTC the same reviews fall on 21 and 22 Nov.
    const e = [at('2026-11-21', '20:00:00'), at('2026-11-23', '01:00:00')]
    expect(streaks(e, now, UTC8)).toEqual({ current: 2, longest: 2 })
    expect(streaks(e, now, 0)).toEqual({ current: 1, longest: 1 })
  })

  it('longest streak covers all history', () => {
    const e = onDays('2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04', '2026-11-21', '2026-11-23')
    expect(streaks(e, now, UTC8)).toEqual({ current: 1, longest: 4 })
    expect(streaks([], now, UTC8)).toEqual({ current: 0, longest: 0 })
  })

  it('recall per deck: share not rated Again over the last 30 days', () => {
    const e = [
      ...Array.from({ length: 16 }, () => ({ ...at('2026-11-20'), deck_id: 'bio' })),
      ...Array.from({ length: 4 }, () => ({ ...at('2026-11-21'), rating: 1, deck_id: 'bio' })),
      ...Array.from({ length: 6 }, () => ({ ...at('2026-11-21'), deck_id: 'chem' })),
      { ...at('2026-10-24'), rating: 1, deck_id: 'bio' }, // before the window
      { ...at('2026-10-01'), deck_id: 'old' }
    ]
    expect(deckRetention(e, now, UTC8)).toEqual([
      { deckId: 'bio', reviews: 20, recalled: 16, share: 0.8 },
      { deckId: 'chem', reviews: 6, recalled: 6, share: null }
    ])
  })

  it('a miss and its retry count as one miss and one pass', () => {
    const e = Array.from({ length: 5 }, () => [
      { ...at('2026-11-22'), rating: 1, deck_id: 'bio' },
      { ...at('2026-11-22', '12:05:00'), rating: 3, deck_id: 'bio' }
    ]).flat()
    expect(deckRetention(e, now, UTC8)).toEqual([{ deckId: 'bio', reviews: 10, recalled: 5, share: 0.5 }])
  })
})

describe('workloadEstimate', () => {
  /** The scheduler's interval at a retention, without fuzz. */
  const fsrsInterval = (desiredRetention: number, stability: number) =>
    fsrsFor({ ...DEFAULT_FSRS_SETTINGS, desiredRetention, enableFuzz: false }).next_interval(stability, 0)
  const review = (stability: number) => ({ state: 2, stability })

  it('sums one review per interval over Review-state cards; higher retention means more reviews', () => {
    const states = [review(10), review(100), { state: 0, stability: 0 }, { state: 1, stability: 2 }, { state: 3, stability: 1 }]
    const w = workloadEstimate(states, 0, [0.85, 0.9, 0.95], fsrsInterval)
    expect(w.reviewCards).toBe(2)
    expect(w.newPerDay).toBe(0)
    expect(w.points.map((p) => p.retention)).toEqual([0.85, 0.9, 0.95])
    // Intervals by hand, (R^(1/DECAY) - 1) / FACTOR × S rounded: 16 and 164 days at 0.85, 10 and 100 at 0.90, 5 and 46 at 0.95.
    const [r85, r90, r95] = w.points.map((p) => p.reviewsPerDay)
    expect(r85).toBeCloseTo(1 / 16 + 1 / 164, 10)
    expect(r90).toBeCloseTo(1 / 10 + 1 / 100, 10)
    expect(r95).toBeCloseTo(1 / 5 + 1 / 46, 10)
    expect(r85).toBeLessThan(r90)
    expect(r90).toBeLessThan(r95)
  })

  it('counts an interval under a day as one day, and adds the new cards a day to every point', () => {
    const w = workloadEstimate([review(0.1), review(4)], 30, [0.9, 0.8], (_r, s) => (s < 1 ? 0.2 : s * 2))
    expect(w.points).toEqual([
      { retention: 0.9, reviewsPerDay: 1 + 1 / 8 + 30 },
      { retention: 0.8, reviewsPerDay: 1 + 1 / 8 + 30 }
    ])
  })

  it('with no Review-state cards the estimate is 0 reviews a day', () => {
    const w = workloadEstimate([{ state: 0 }, null], 0, [0.85, 0.9, 0.95], fsrsInterval)
    expect(w).toEqual({ reviewCards: 0, newPerDay: 0, points: [0.85, 0.9, 0.95].map((retention) => ({ retention, reviewsPerDay: 0 })) })
  })
})
