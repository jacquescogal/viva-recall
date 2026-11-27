import { describe, expect, it } from 'vitest'
import { DEFAULT_FSRS_SETTINGS } from '@shared/types'
import { REPLAY_MAX_ANSWER_MS, replayGrade, replayHistory } from './replay'
import { emptyState, step } from './scheduler'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 0, 5, 9)
const params = { ...DEFAULT_FSRS_SETTINGS, enableFuzz: true }

describe('replayHistory', () => {
  it('chains Again, Good, Good on three days into a future due date, the same each time', () => {
    const log = [
      { id: T0, ease: 1, type: 0, time: 8000 },
      { id: T0 + DAY, ease: 3, type: 0, time: 6000 },
      { id: T0 + 2 * DAY, ease: 3, type: 1, time: 4000 }
    ]
    const r = replayHistory(log, params, 2)
    expect(r.entries.map((e) => e.rating)).toEqual([1, 3, 3])
    expect(r.entries[0].before).toEqual(emptyState(new Date(T0)))
    for (let i = 1; i < r.entries.length; i++) expect(r.entries[i].before).toEqual(r.entries[i - 1].after)
    expect(r.final).toEqual(r.entries[2].after)
    expect(Date.parse(r.final!.due)).toBeGreaterThan(T0 + 2 * DAY)
    expect(r.entries.map((e) => e.reviewedAt)).toEqual([T0, T0 + DAY, T0 + 2 * DAY].map((t) => new Date(t).toISOString()))
    expect(r.entries.map((e) => e.answerMs)).toEqual([8000, 6000, 4000])
    // Each step is the scheduler's own step.
    expect(r.entries[1].after).toEqual(step(r.entries[1].before, 3, new Date(T0 + DAY), params))
    expect(replayHistory(log, params, 2)).toEqual(r)
  })

  it('sorts by time and skips manual reschedules, button 0, unknown types and invalid times', () => {
    const log = [
      { id: T0 + DAY, ease: 3, type: 1, time: 1000 },
      { id: T0 + 2 * DAY, ease: 0, type: 4, time: 0 }, // manual reschedule
      { id: T0 + 3 * DAY, ease: 3, type: 4, time: 0 }, // manual reschedule with a button
      { id: T0 + 4 * DAY, ease: 0, type: 1, time: 0 }, // not an answer
      { id: T0 + 5 * DAY, ease: 3, type: 5, time: 0 }, // rescheduled (unknown type)
      { id: T0 + 6 * DAY, ease: 7, type: 1, time: 0 },
      { id: Number.NaN, ease: 3, type: 1, time: 0 },
      { id: T0, ease: 1, type: 0, time: 1000 }
    ]
    const r = replayHistory(log, params, 2)
    expect(r.entries.map((e) => [e.reviewedAt, e.rating])).toEqual([
      [new Date(T0).toISOString(), 1],
      [new Date(T0 + DAY).toISOString(), 3]
    ])
  })

  it('starts new when nothing is an answer', () => {
    expect(replayHistory([{ id: T0, ease: 0, type: 4, time: 0 }], params, 2)).toEqual({ entries: [], final: null })
    expect(replayHistory([], params, 2)).toEqual({ entries: [], final: null })
  })

  it('maps scheduler-v1 learning and relearning buttons 2 and 3 to Good and Easy', () => {
    expect(replayGrade({ ease: 2, type: 0 }, 1)).toBe(3)
    expect(replayGrade({ ease: 3, type: 0 }, 1)).toBe(4)
    expect(replayGrade({ ease: 3, type: 2 }, 1)).toBe(4)
    expect(replayGrade({ ease: 1, type: 0 }, 1)).toBe(1)
    // Review entries, and every entry from v2 on, keep their button.
    expect(replayGrade({ ease: 3, type: 1 }, 1)).toBe(3)
    expect(replayGrade({ ease: 2, type: 0 }, 2)).toBe(2)
    expect(replayGrade({ ease: 3, type: 3 }, 1)).toBe(3)
    const r = replayHistory([{ id: T0, ease: 3, type: 0, time: 0 }], params, 1)
    expect(r.entries[0].rating).toBe(4)
  })

  it('caps answer times and treats non-positive ones as not timed', () => {
    const r = replayHistory(
      [
        { id: T0, ease: 3, type: 0, time: 10 * 60_000 },
        { id: T0 + 1, ease: 3, type: 0, time: 0 },
        { id: T0 + 2, ease: 3, type: 0, time: -5 }
      ],
      params,
      2
    )
    expect(r.entries.map((e) => e.answerMs)).toEqual([REPLAY_MAX_ANSWER_MS, null, null])
  })
})
