import { describe, expect, it } from 'vitest'
import { workloadRetentions, workloadText } from './WorkloadEstimate'

const at = (points: [number, number][], reviewCards = 5, newPerDay = 0) => ({
  reviewCards,
  newPerDay,
  points: points.map(([retention, reviewsPerDay]) => ({ retention, reviewsPerDay }))
})

describe('workloadRetentions', () => {
  it('is the chosen retention, then 5 points lower and higher, kept within 70–97% without repeats', () => {
    expect(workloadRetentions(0.9)).toEqual([0.9, 0.85, 0.95])
    expect(workloadRetentions(0.7)).toEqual([0.7, 0.75])
    expect(workloadRetentions(0.72)).toEqual([0.72, 0.7, 0.77])
    expect(workloadRetentions(0.97)).toEqual([0.97, 0.92])
  })
})

describe('workloadText', () => {
  it('names each retention, says it is rough, and rounds to whole reviews from 10, one decimal below', () => {
    expect(workloadText(at([[0.9, 42.4], [0.85, 30.2], [0.95, 69.5]]))).toBe('About 42 reviews/day at 90% · 30 at 85% · 70 at 95% (rough estimate)')
    expect(workloadText(at([[0.9, 4.24], [0.85, 3.96], [0.95, 9.97]]))).toBe('About 4.2 reviews/day at 90% · 4 at 85% · 10 at 95% (rough estimate)')
  })

  it('says how many new cards it includes, two significant figures below 1, and "under 0.01" for a tiny figure', () => {
    expect(workloadText(at([[0.9, 31.2], [0.85, 30.4]], 2, 30))).toBe('About 31 reviews/day at 90% · 30 at 85%, including 30 new cards (rough estimate)')
    expect(workloadText(at([[0.8, 0.1234], [0.75, 0.0871], [0.85, 0.1549]], 2))).toBe('About 0.12 reviews/day at 80% · 0.087 at 75% · 0.15 at 85% (rough estimate)')
    expect(workloadText(at([[0.85, 0.004], [0.9, 0.0072], [0.95, 0.3]], 2))).toBe('Under 0.01 reviews/day at 85% · under 0.01 at 90% · 0.3 at 95% (rough estimate)')
    expect(workloadText(at([[0.9, 5]], 2, 1))).toBe('About 5 reviews/day at 90%, including 1 new card (rough estimate)')
  })

  it('says there is not enough review history yet with no Review-state cards', () => {
    expect(workloadText(at([[0.9, 0]], 0))).toBe("0 reviews/day so far: there isn't enough review history yet for an estimate.")
    expect(workloadText(at([[0.9, 30]], 0, 30))).toBe("0 reviews/day so far: there isn't enough review history yet for an estimate. New cards add up to 30 a day.")
  })
})
