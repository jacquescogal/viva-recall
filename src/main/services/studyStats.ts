import type { Forecast, StudyStats } from '@shared/types'
import type { Repo } from '../db/repo'
import { addDays, monthDays } from '@shared/dates'
import {
  bucketByLocalDate,
  lastDays,
  localDate,
  localDayStart,
  maturity,
  perCardTime,
  retention,
  TIMED_WINDOW
} from '../domain/stats'

/**
 * Workload and progress figures for the Study screen. `tz` is the renderer's `getTimezoneOffset()`.
 * Each selected deck includes its subdecks that share its state; an empty selection means every active deck.
 */
export class StudyStatsService {
  constructor(
    private repo: Repo,
    private now: () => Date = () => new Date()
  ) {}

  stats(selected: string[], tz: number): StudyStats {
    const deckIds = this.repo.studyDecks(selected)
    const now = this.now()
    const schedules = this.repo.readySchedules(deckIds)
    const nowIso = now.toISOString()
    const windowStart = new Date(localDayStart(lastDays(now, tz)[0], tz)).toISOString()
    const recent = this.repo.countedReviews(deckIds, windowStart)
    const live = this.repo.countedReviews(deckIds).filter((e) => e.superseded_by === null)
    return {
      due: schedules.filter((s) => s.due_at <= nowIso).length,
      perCard: perCardTime(this.repo.recentAnswerDurations(TIMED_WINDOW)),
      retention: retention(recent, now, tz),
      maturity: maturity(schedules, live, now, tz)
    }
  }

  forecast(selected: string[], month: string, tz: number): Forecast {
    const deckIds = this.repo.studyDecks(selected)
    const now = this.now()
    const buckets = bucketByLocalDate(this.repo.readySchedules(deckIds), now, tz)
    const dates = monthDays(month)
    // Running total up to each day, including everything due before the month starts.
    let running = 0
    for (const [date, day] of buckets) if (date < dates[0]) running += day.count
    const aheadCounts: Record<string, number> = {}
    const days = dates.map((date) => {
      const day = buckets.get(date) ?? { date, count: 0, byDeck: {} }
      running += day.count
      aheadCounts[date] = running
      return day
    })
    return {
      today: localDate(now, tz),
      month,
      days,
      aheadCounts,
      perCard: perCardTime(this.repo.recentAnswerDurations(TIMED_WINDOW))
    }
  }

  /** Cards due tomorrow, and over the next 7 days (tomorrow through a week from today). */
  dueNext(selected: string[], tz: number): { tomorrow: number; week: number } {
    const deckIds = this.repo.studyDecks(selected)
    const now = this.now()
    const today = localDate(now, tz)
    const buckets = bucketByLocalDate(this.repo.readySchedules(deckIds), now, tz)
    let week = 0
    for (let k = 1; k <= 7; k++) week += buckets.get(addDays(today, k))?.count ?? 0
    return { tomorrow: buckets.get(addDays(today, 1))?.count ?? 0, week }
  }
}
