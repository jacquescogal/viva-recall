import { describe, expect, it } from 'vitest'
import { addDays, addMonths } from '@shared/dates'
import {
  appealOutcome,
  calendarWeeks,
  estimateText,
  fmtDuration,
  heldBackText,
  heldBackTotal,
  limitScopeText,
  paddedWeeks,
  rollingRetention,
  shade,
  summarize,
  visibleWeeks,
  type SessionEntry
} from './studyStats'

describe('durations', () => {
  it('12 cards at 45 s is ~9 min', () => {
    expect(estimateText(12, { ms: 45_000, estimated: false })).toBe('~9 min')
  })
  it('under a minute', () => {
    expect(fmtDuration(59_999)).toBe('under a minute')
    expect(estimateText(1, { ms: 45_000, estimated: true })).toBe('under a minute')
  })
})

describe('calendar', () => {
  it('November 2026 starts on a Sunday, Monday-first grid', () => {
    const w = calendarWeeks('2026-11')
    expect(w[0]).toEqual([null, null, null, null, null, null, '2026-11-01'])
    expect(w[w.length - 1][0]).toBe('2026-11-30')
    expect(w.every((r) => r.length === 7)).toBe(true)
  })
  it('hides weeks entirely in the past', () => {
    const w = visibleWeeks('2026-11', '2026-11-23')
    expect(w).toHaveLength(2)
    expect(w[0][0]).toBe('2026-11-23')
    expect(visibleWeeks('2026-12', '2026-11-23')).toEqual(calendarWeeks('2026-12'))
  })
  it('always lays out 6 consecutive weeks, padding with the adjacent months\' days', () => {
    // February 2027 spans 4 weeks, December 2026 5, August 2027 6.
    expect(calendarWeeks('2027-02')).toHaveLength(4)
    expect(calendarWeeks('2026-12')).toHaveLength(5)
    expect(calendarWeeks('2027-08')).toHaveLength(6)
    for (const m of ['2027-02', '2026-12', '2027-08']) {
      const w = paddedWeeks(m, '2026-11-23')
      expect(w).toHaveLength(6)
      expect(w.every((r) => r.length === 7)).toBe(true)
      // Every day of the month is in place; every other cell is an adjacent month's day.
      const cal = calendarWeeks(m)
      cal.forEach((r, i) => r.forEach((d, k) => d && expect(w[i][k]).toBe(d)))
      const flat = w.flat()
      flat.forEach((d, k) => k > 0 && expect(d).toBe(addDays(flat[k - 1], 1)))
      expect(flat.filter((d) => d.startsWith(m))).toHaveLength(cal.flat().filter(Boolean).length)
    }
    expect(paddedWeeks('2027-02', '2026-11-23')[5]).toEqual(['2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14'])
    // December 2026 starts on a Tuesday: Monday 30 November leads.
    expect(paddedWeeks('2026-12', '2026-11-23')[0][0]).toBe('2026-11-30')
    const nov = paddedWeeks('2026-11', '2026-11-23')
    expect(nov.map((r) => r[0])).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
    expect(nov[5][6]).toBe('2027-01-03')
  })
  it('rolling retention smooths sparse days and skips thin windows', () => {
    const daily = [
      { reviews: 1, recalled: 1 },
      { reviews: 1, recalled: 0 },
      { reviews: 2, recalled: 2 },
      { reviews: 0, recalled: 0 }
    ]
    expect(rollingRetention(daily, 7, 3)).toEqual([null, null, 0.75, 0.75])
  })
  it('month arithmetic crosses years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })
  it('shading is relative to the busiest day', () => {
    expect(shade(0, 10)).toBe(0)
    expect(shade(1, 10)).toBe(1)
    expect(shade(5, 10)).toBe(2)
    expect(shade(10, 10)).toBe(4)
  })
})

const e = (o: Partial<SessionEntry>): SessionEntry => ({
  cardId: 'c',
  question: 'q',
  auto: { verdict: 'correct', subtype: null },
  grade: 3,
  disputed: false,
  changedByAppeal: false,
  ...o
})

describe('appealOutcome', () => {
  const log = (rating: 1 | 3, mark_id = 'm', superseded_by: string | null = null) => ({ rating, mark_id, superseded_by })
  it('an overturn from wrong to right changes the outcome', () => {
    expect(appealOutcome(1, [log(1, 'm', 'x'), log(3)], 'm')).toEqual({ grade: 3, changed: true })
  })
  it('an appeal that upholds the verdict changes nothing', () => {
    expect(appealOutcome(1, [log(1)], 'm')).toEqual({ grade: 1, changed: false })
  })
  it('an unsure mark gets its first rating, which is not a change', () => {
    expect(appealOutcome(null, [log(3)], 'm')).toEqual({ grade: 3, changed: false })
  })
  it('a closed appeal with no rating keeps what there was', () => {
    expect(appealOutcome(null, [log(3, 'other')], 'm')).toEqual({ grade: null, changed: false })
  })
  it('an undone entry is not live', () => {
    const undone = { ...log(3), undone_at: '2026-11-27T10:00:00.000Z' }
    expect(appealOutcome(1, [undone], 'm')).toEqual({ grade: 1, changed: false })
  })
})

describe('summarize', () => {
  it('mixed session', () => {
    const entries = [
      ...Array.from({ length: 9 }, () => e({})),
      e({ cardId: 'a', question: 'What does QE do to yields?', auto: { verdict: 'wrong', subtype: 'incomplete' }, grade: 1 }),
      e({ cardId: 'b', question: 'b?', auto: { verdict: 'wrong', subtype: 'incomplete' }, grade: 1 }),
      e({ cardId: 'c2', question: 'c?', auto: { verdict: 'wrong', subtype: 'misconception' }, grade: 1 })
    ]
    const s = summarize({ entries, startedAt: 0, endedAt: 540_000, aheadTo: null, deckIds: [] })
    expect(s).toMatchObject({ reviewed: 12, recalled: 9, missed: 3, ms: 540_000, verdicts: { correct: 9, wrong: 3, unsure: 0 } })
    expect(s.wrongBy).toEqual([
      ['incomplete', 2],
      ['misconception', 1]
    ])
    expect(s.missedList.map((m) => m.cardId)).toEqual(['a', 'b', 'c2'])
  })
  it('an appeal that changes the outcome counts the card as recalled', () => {
    const s = summarize({
      entries: [e({ auto: { verdict: 'wrong', subtype: 'incomplete' }, grade: 3, disputed: true, changedByAppeal: true })],
      startedAt: 0,
      endedAt: 1,
      aheadTo: null,
      deckIds: []
    })
    expect(s).toMatchObject({ recalled: 1, missed: 0, disputes: 1, changed: 1 })
    expect(s.missedList).toEqual([])
  })
  it('manual cards count by rating only', () => {
    const s = summarize({ entries: [e({ auto: null, grade: 1 })], startedAt: 0, endedAt: 1, aheadTo: null, deckIds: [] })
    expect(s.verdicts).toEqual({ correct: 0, wrong: 0, unsure: 0 })
    expect(s.missed).toBe(1)
  })
  it('leaves multiple-choice answers out of the marker counts but counts them as recalled or missed', () => {
    // A multiple-choice answer is checked locally: the Study screen records it with no marker verdict.
    const s = summarize({
      entries: [
        e({ cardId: 'a', question: 'a?', auto: { verdict: 'correct', subtype: null }, grade: 3 }),
        e({ cardId: 'b', question: 'b?', auto: { verdict: 'wrong', subtype: 'incomplete' }, grade: 1 }),
        e({ cardId: 'm', question: 'm?', auto: null, grade: 3 })
      ],
      startedAt: 0,
      endedAt: 1,
      aheadTo: null,
      deckIds: []
    })
    expect(s).toMatchObject({ reviewed: 3, recalled: 2, missed: 1, verdicts: { correct: 1, wrong: 1, unsure: 0 } })
    expect(s.wrongBy).toEqual([['incomplete', 1]])
  })
  it('has no marker counts for a session of only multiple-choice answers', () => {
    const s = summarize({
      entries: [e({ cardId: 'a', auto: null, grade: 3 }), e({ cardId: 'b', auto: null, grade: 1 })],
      startedAt: 0,
      endedAt: 1,
      aheadTo: null,
      deckIds: []
    })
    expect(s).toMatchObject({ recalled: 1, missed: 1, verdicts: { correct: 0, wrong: 0, unsure: 0 }, wrongBy: [] })
  })
  it('counts a retried card once, as missed, and counts its retries', () => {
    const s = summarize({
      entries: [
        e({ cardId: 'a', question: 'a?', auto: { verdict: 'wrong', subtype: null }, grade: 1 }),
        e({ cardId: 'b', question: 'b?' }),
        e({ cardId: 'a', question: 'a?', auto: { verdict: 'wrong', subtype: null }, grade: 1, retry: true }),
        e({ cardId: 'a', question: 'a?', grade: 3, retry: true }),
        e({ cardId: 'c', question: 'c?', auto: null, grade: 2 })
      ],
      startedAt: 0,
      endedAt: 1,
      aheadTo: null,
      deckIds: []
    })
    expect(s).toMatchObject({ reviewed: 3, recalled: 2, missed: 1, retries: 2, verdicts: { correct: 2, wrong: 2, unsure: 0 } })
    expect(s.missedList).toEqual([{ cardId: 'a', question: 'a?', retries: 2 }])
  })
})

describe('daily limit texts', () => {
  const decks = [
    { id: 'bio', name: 'Bio', parent_id: null },
    { id: 'cell', name: 'Cell', parent_id: 'bio' },
    { id: 'chem', name: 'Chem', parent_id: null }
  ]
  const limits = { newPerDay: 30, reviewsPerDay: 300 }

  it('totals and words the held-back cards', () => {
    expect(heldBackTotal({ new: 470, review: 12 })).toBe(482)
    expect(heldBackText({ new: 470, review: 0 })).toBe('470 new cards')
    expect(heldBackText({ new: 0, review: 1 })).toBe('1 review')
    expect(heldBackText({ new: 1, review: 12 })).toBe('1 new card and 12 reviews')
    expect(heldBackText({ new: 0, review: 0 })).toBe('')
  })

  it('names the limits that apply to the selection, as the queue applies them', () => {
    const deep = [...decks, { id: 'organelle', name: 'Organelle', parent_id: 'cell' }]
    // All decks: every deck above a card applies.
    expect(limitScopeText([], decks, limits)).toBe("Each deck has its own daily limit, and a parent deck's limit also covers its subdecks.")
    // Several unrelated decks.
    expect(limitScopeText(['bio', 'chem'], decks, limits)).toBe("Each selected deck has its own daily limit, which also covers its subdecks; each subdeck's own limit applies too.")
    // Several decks, one inside another: the selected parent's limit also covers the selected subdeck.
    expect(limitScopeText(['bio', 'cell'], decks, limits)).toBe(
      "Each selected deck has its own daily limit, which also covers its subdecks; each subdeck's own limit applies too."
    )
    expect(limitScopeText(['organelle', 'chem', 'bio'], deep, limits)).toBe(
      "Each selected deck has its own daily limit, which also covers its subdecks; each subdeck's own limit applies too."
    )
    // One parent deck: its limit is shared with its subdecks, and each subdeck's own limit applies too.
    expect(limitScopeText(['bio'], decks, limits)).toBe(
      "Bio's daily limit (30 new cards and 300 reviews a day) is shared with its subdecks; each subdeck's own limit also applies to its cards."
    )
    // One deck without subdecks.
    expect(limitScopeText(['chem'], decks, { newPerDay: 1, reviewsPerDay: 300 })).toBe("Chem's daily limit (1 new card and 300 reviews a day) applies.")
    // A subdeck studied alone uses its own limit; with subdecks of its own, it is shared with them too.
    expect(limitScopeText(['cell'], decks, { newPerDay: 2, reviewsPerDay: 300 })).toBe(
      'Cell, studied on its own, uses its own daily limit (2 new cards and 300 reviews a day).'
    )
    expect(limitScopeText(['cell'], deep, { newPerDay: 2, reviewsPerDay: 300 })).toBe(
      "Cell, studied on its own, uses its own daily limit (2 new cards and 300 reviews a day), shared with its subdecks; each subdeck's own limit also applies to its cards."
    )
    // Without the figures (the settings not loaded), the scope is still said.
    expect(limitScopeText(['bio'], decks)).toBe("Bio's daily limit is shared with its subdecks; each subdeck's own limit also applies to its cards.")
  })
})
