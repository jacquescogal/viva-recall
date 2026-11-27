import { DEFAULT_FSRS_SETTINGS, type DailyLimits, type Forecast, type FsrsSettings, type StudyHistory, type StudyStats, type WorkloadEstimate } from '@shared/types'
import type { Repo } from '../db/repo'
import { addDays, monthDays, monthOf } from '@shared/dates'
import {
  bucketByLocalDate,
  deckRetention,
  lastDays,
  localDate,
  localDayStart,
  maturity,
  perCardTime,
  retention,
  reviewHeatmap,
  streaks,
  TIMED_WINDOW,
  workloadEstimate
} from '../domain/stats'
import { admit, DEFAULT_LIMITS, kindOfState } from '../domain/limits'
import { fsrsFor } from '../domain/scheduler'
import { todayQueue } from './study'

/** The earliest date strictly after `after` (YYYY-MM-DD) among `dates`, or null. */
export function nextDueDate(dates: Iterable<string>, after: string): string | null {
  let best: string | null = null
  for (const d of dates) if (d > after && (best === null || d < best)) best = d
  return best
}

/**
 * Workload and progress figures for the Study screen. `tz` is the renderer's `getTimezoneOffset()`.
 * Each selected deck includes its subdecks that share its state; an empty selection means every active deck.
 */
export class StudyStatsService {
  constructor(
    private repo: Repo,
    private now: () => Date = () => new Date(),
    private limits: () => DailyLimits = () => DEFAULT_LIMITS,
    private fsrs: () => FsrsSettings = () => DEFAULT_FSRS_SETTINGS
  ) {}

  stats(selected: string[], tz: number): StudyStats {
    const deckIds = this.repo.studyDecks(selected)
    const now = this.now()
    const schedules = this.repo.readySchedules(deckIds)
    const nowIso = now.toISOString()
    const windowStart = new Date(localDayStart(lastDays(now, tz)[0], tz)).toISOString()
    const recent = this.repo.countedReviews(deckIds, windowStart)
    const live = this.repo.countedReviews(deckIds).filter((e) => e.superseded_by === null)
    const today = todayQueue(this.repo, selected, now, tz, this.limits())
    return {
      due: schedules.filter((s) => s.due_at <= nowIso).length,
      toStudy: today.items.length,
      heldBack: today.heldBack,
      perCard: perCardTime(this.repo.recentAnswerDurations(TIMED_WINDOW)),
      retention: retention(recent, now, tz),
      maturity: maturity(this.repo.maturitySchedules(deckIds), live, now, tz)
    }
  }

  /**
   * `after` is the day the user has selected in the viewed month, if any: "Next due" steps forward from it.
   * Without one it starts from today in the current month (or earlier), else from the start of the viewed month.
   */
  forecast(selected: string[], month: string, tz: number, after: string | null = null): Forecast {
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
    const today = localDate(now, tz)
    const from =
      after && monthOf(after) === month && after >= today ? after : month <= monthOf(today) ? today : addDays(dates[0], -1)
    return {
      today,
      month,
      days,
      aheadCounts,
      nextDue: nextDueDate(buckets.keys(), from),
      perCard: perCardTime(this.repo.recentAnswerDurations(TIMED_WINDOW)),
      todayHeldBack: todayQueue(this.repo, selected, now, tz, this.limits()).heldBack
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

  /** Heatmap, streaks and per-deck retention, from counted reviews in the same decks as the forecast. */
  history(selected: string[], tz: number): StudyHistory {
    const deckIds = this.repo.studyDecks(selected)
    const now = this.now()
    const entries = this.repo.countedReviewDays(deckIds)
    return {
      today: localDate(now, tz),
      days: reviewHeatmap(entries, now, tz),
      streak: streaks(entries, now, tz),
      decks: deckRetention(entries, now, tz)
    }
  }

  /**
   * Rough reviews a day at each retention (see `workloadEstimate`) over the ready, unsuspended cards in the decks.
   * Intervals are the scheduler's at that retention, without fuzz and within the global maximum interval; the
   * retention is applied to every card, deck overrides included. New cards a day are those the daily new-card
   * limits would admit with nothing studied yet, from the new cards waiting.
   */
  workload(selected: string[], retentions: number[]): WorkloadEstimate {
    const deckIds = this.repo.studyDecks(selected)
    const schedules = this.repo.readySchedules(deckIds)
    const decks = this.repo.listDecks({ includeArchived: true })
    const known = new Set(decks.map((d) => d.id))
    const { admitted } = admit({
      candidates: schedules
        .filter((s) => kindOfState((s.state as { state?: number } | null)?.state) === 'new')
        .map((s) => ({ cardId: s.card_id, deckId: s.deck_id, kind: 'new' as const })),
      parents: new Map(decks.map((d) => [d.id, d.parent_id])),
      overrides: new Map(decks.map((d) => [d.id, { newPerDay: d.new_per_day ?? null, reviewsPerDay: d.reviews_per_day ?? null }])),
      global: this.limits(),
      doneToday: new Map(),
      roots: selected.length ? new Set(selected.filter((d) => known.has(d))) : null
    })
    const { maximumInterval } = this.fsrs()
    return workloadEstimate(
      schedules.map((s) => s.state),
      admitted.length,
      retentions,
      (desiredRetention, stability) => fsrsFor({ desiredRetention, maximumInterval, enableFuzz: false }).next_interval(stability, 0)
    )
  }
}
