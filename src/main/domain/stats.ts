import type { ForecastDay, MaturityStats, PerCardTime, RetentionStats, ReviewLogRow } from '@shared/types'

/** Study statistics as pure functions over rows. `tz` is `Date.getTimezoneOffset()` (minutes; UTC+8 is -480). */

export const FALLBACK_MS_PER_CARD = 45_000
export const MIN_TIMED_ANSWERS = 20
export const TIMED_WINDOW = 50
export const MIN_RETENTION_REVIEWS = 10
export const MATURE_DAYS = 21
export const WINDOW_DAYS = 30
/** ts-fsrs `State.Review`. */
const REVIEW_STATE = 2

const DAY = 86_400_000

/** Local calendar date (YYYY-MM-DD) of an instant. */
export function localDate(at: string | Date | number, tz: number): string {
  const t = typeof at === 'number' ? at : new Date(at).getTime()
  return new Date(t - tz * 60_000).toISOString().slice(0, 10)
}

/** The instant a local date starts. */
export function localDayStart(date: string, tz: number): number {
  return Date.parse(`${date}T00:00:00.000Z`) + tz * 60_000
}

/** Last millisecond of a local date, as an ISO string (for `due_at <= cutoff`). */
export function localDayEndIso(date: string, tz: number): string {
  return new Date(localDayStart(date, tz) + DAY - 1).toISOString()
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + n * DAY).toISOString().slice(0, 10)
}

/** The last `n` local dates, oldest first, ending today. */
export function lastDays(now: Date, tz: number, n = WINDOW_DAYS): string[] {
  const today = localDate(now, tz)
  return Array.from({ length: n }, (_, k) => addDays(today, k - n + 1))
}

/** Median of the latest timed answers; a fixed fallback until there are enough. Durations are newest first. */
export function perCardTime(durations: number[]): PerCardTime {
  const recent = durations.slice(0, TIMED_WINDOW)
  if (recent.length < MIN_TIMED_ANSWERS) return { ms: FALLBACK_MS_PER_CARD, estimated: true }
  const s = [...recent].sort((a, b) => a - b)
  const mid = s.length >> 1
  const ms = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
  return { ms: Math.round(ms), estimated: false }
}

const stateOf = (s: unknown) => (s as { state?: number } | null)?.state
const stabilityOf = (s: unknown) => (s as { stability?: number } | null)?.stability ?? 0

/** Retention over the window: counted reviews of review-state cards rated Hard or better. */
export function retention(entries: ReviewLogRow[], now: Date, tz: number): RetentionStats {
  const days = lastDays(now, tz)
  const byDay = new Map(days.map((d) => [d, { date: d, reviews: 0, recalled: 0 }]))
  let reviews = 0
  let recalled = 0
  let auto = 0
  for (const e of entries) {
    if (stateOf(e.state_before) !== REVIEW_STATE) continue
    const day = byDay.get(localDate(e.reviewed_at, tz))
    if (!day) continue
    reviews++
    day.reviews++
    if (e.rating >= 2) {
      recalled++
      day.recalled++
    }
    if (e.source === 'auto') auto++
  }
  return {
    reviews,
    share: reviews >= MIN_RETENTION_REVIEWS ? recalled / reviews : null,
    autoShare: reviews ? auto / reviews : null,
    daily: [...byDay.values()]
  }
}

/**
 * Mature cards now, and at the end of each day in the window. `current` is each ready card's FSRS
 * state; history is the cards' live (not replaced, not reset-retired) log entries.
 */
export function maturity(
  current: { card_id: string; state: unknown }[],
  history: ReviewLogRow[],
  now: Date,
  tz: number
): MaturityStats {
  const days = lastDays(now, tz)
  const ends = days.map((d) => localDayStart(d, tz) + DAY - 1)
  const byCard = new Map<string, ReviewLogRow[]>()
  for (const c of current) byCard.set(c.card_id, [])
  for (const e of history) byCard.get(e.card_id)?.push(e)
  const counts = days.map(() => 0)
  for (const c of current) {
    // A card reset with no reviews since has no live history: it is not mature on any day.
    if (!(c.state as { reps?: number } | null)?.reps) continue
    const log = byCard.get(c.card_id)!.sort((a, b) => a.reviewed_at.localeCompare(b.reviewed_at))
    let k = -1
    ends.forEach((end, d) => {
      while (k + 1 < log.length && Date.parse(log[k + 1].reviewed_at) <= end) k++
      if (k >= 0 && stabilityOf(log[k].state_after) >= MATURE_DAYS) counts[d]++
    })
  }
  const mature = current.filter((c) => stabilityOf(c.state) >= MATURE_DAYS).length
  // Today's point is now: keep it consistent with the headline count.
  counts[counts.length - 1] = mature
  return { mature, daily: days.map((date, d) => ({ date, mature: counts[d] })) }
}

/** Buckets due cards by local date; everything due by the end of today, overdue included, lands on today. */
export function bucketByLocalDate(rows: { due_at: string; deck_id: string }[], now: Date, tz: number): Map<string, ForecastDay> {
  const today = localDate(now, tz)
  const out = new Map<string, ForecastDay>()
  for (const r of rows) {
    const d = localDate(r.due_at, tz)
    const date = d < today ? today : d
    const day = out.get(date) ?? { date, count: 0, byDeck: {} }
    day.count++
    day.byDeck[r.deck_id] = (day.byDeck[r.deck_id] ?? 0) + 1
    out.set(date, day)
  }
  return out
}

/** Every date in a YYYY-MM month. */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: n }, (_, k) => `${month}-${String(k + 1).padStart(2, '0')}`)
}
