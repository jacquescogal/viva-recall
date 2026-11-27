import { RETENTION_MAX, RETENTION_MIN, type WorkloadEstimate } from '@shared/types'
import { call } from '../api'
import { useAsync } from './ui'

/** How far either side of the chosen retention the estimate compares. */
const STEP = 0.05

const hundredths = (r: number) => Math.round(r * 100) / 100

/** The retentions to estimate at: the chosen one, then 5 points lower and higher, kept in range and without repeats. */
export function workloadRetentions(r: number): number[] {
  const out: number[] = []
  for (const x of [r, r - STEP, r + STEP]) {
    const v = hundredths(Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, x)))
    if (!out.includes(v)) out.push(v)
  }
  return out
}

/**
 * A reviews-a-day figure: whole numbers from 10, one decimal from 1, and two significant figures below 1 (so a
 * small collection still shows the trade-off: 0.087 · 0.12 · 0.15, not 0.1 · 0.1 · 0.1). A non-zero figure
 * under 0.01 reads "under 0.01".
 */
function perDay(n: number): string {
  if (n > 0 && n < 0.01) return 'under 0.01'
  if (n < 1) return String(Number(n.toPrecision(2)))
  return n < 9.95 ? String(Math.round(n * 10) / 10) : String(Math.round(n))
}
const pct = (r: number) => `${Math.round(r * 100)}%`

/** The estimate as one line, e.g. "About 42 reviews/day at 90% · 30 at 85% · 70 at 95% (rough estimate)". */
export function workloadText(w: WorkloadEstimate): string {
  if (!w.reviewCards) {
    const fresh = w.newPerDay ? ` New cards add up to ${perDay(w.newPerDay)} a day.` : ''
    return `0 reviews/day so far: there isn't enough review history yet for an estimate.${fresh}`
  }
  const points = w.points.map((p, i) => {
    const n = perDay(p.reviewsPerDay)
    if (i) return `${n} at ${pct(p.retention)}`
    return n.startsWith('under') ? `Under ${n.slice(6)} reviews/day at ${pct(p.retention)}` : `About ${n} reviews/day at ${pct(p.retention)}`
  })
  const fresh = w.newPerDay ? `, including ${perDay(w.newPerDay)} new ${w.newPerDay === 1 ? 'card' : 'cards'}` : ''
  return `${points.join(' · ')}${fresh} (rough estimate)`
}

/**
 * The workload estimate for `deckIds` (empty = every active deck) at `retention` and either side of it, as a line
 * whose `id` a retention field uses as its description. Fetched again when `refreshKey` changes (after a save).
 */
export function WorkloadLine({ id, deckIds, retention, refreshKey = 0 }: { id: string; deckIds: string[]; retention: number; refreshKey?: number }) {
  const retentions = workloadRetentions(retention)
  const estimate = useAsync(() => call('study:workload', deckIds, retentions), [deckIds.join(','), retentions.join(','), refreshKey])
  const text = estimate.data ? workloadText(estimate.data) : estimate.error ? "Couldn't estimate the daily workload." : 'Estimating the daily workload…'
  return (
    <p id={id} className="small muted workload-estimate">
      {text}
    </p>
  )
}
