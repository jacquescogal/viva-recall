import { monthDays } from '@shared/dates'
import type { Grade, RatingSource, ReviewLogRow } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  bucketByLocalDate,
  FALLBACK_MS_PER_CARD,
  lastDays,
  localDate,
  localDayEndIso,
  maturity,
  perCardTime,
  retention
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
    answer_ms: null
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
