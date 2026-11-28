import { DEFAULT_FSRS_SETTINGS, EXAM_BUFFER_DEFAULT, type DailyLimits, type Deck, type ExamPlan, type FsrsSettings } from '@shared/types'
import type { Repo } from '../db/repo'
import { DEFAULT_LIMITS } from '../domain/limits'
import { planExam } from '../domain/planner'
import { effectiveRetention, type StoredFsrs } from '../domain/scheduler'
import { localDate, localDayStart } from '../domain/stats'

/**
 * Exam dates and the advice for them (exam-planner spec). Only `apply` changes anything beyond the date, and only the
 * deck's new-card limit, through the daily-limits setter. `tz` is the renderer's `getTimezoneOffset()`.
 */
export class PlannerService {
  constructor(
    private repo: Repo,
    private now: () => Date = () => new Date(),
    private limits: () => DailyLimits = () => DEFAULT_LIMITS,
    private fsrs: () => FsrsSettings = () => DEFAULT_FSRS_SETTINGS
  ) {}

  setExamDate(deckId: string, date: string | null): Deck {
    return this.repo.setDeckExamDate(deckId, date)
  }

  /**
   * The deck's plan, or null when it has no exam date. It covers the decks a study session of this deck covers
   * (subdecks sharing its effective state; never archived ones) and their ready, unsuspended cards.
   */
  plan(deckId: string, tz: number, bufferDays = EXAM_BUFFER_DEFAULT): ExamPlan | null {
    const deck = this.repo.getDeck(deckId)
    if (!deck) throw new Error('No such deck')
    if (!deck.exam_date) return null
    const now = this.now()
    const global = this.fsrs()
    const retention = new Map<string, number>()
    const retentionOf = (id: string) => {
      let r = retention.get(id)
      if (r === undefined) retention.set(id, (r = effectiveRetention(this.repo.deckRetention(id)?.value, global)))
      return r
    }
    // The planner wants due order (new cards start in it); sorting here is cheaper than in the query.
    const rows = this.repo.readyStateRows(this.repo.studyDecks([deckId])).sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0))
    const cards = rows.map(([deck, json, due]) => {
      const state = JSON.parse(json) as StoredFsrs
      state.due = due
      return { state, desiredRetention: retentionOf(deck) }
    })
    // Counted as the daily limits count them: every subdeck's reviews also count against this deck.
    const done = this.repo.reviewsDoneSince(new Date(localDayStart(localDate(now, tz), tz)).toISOString())
    const newStartedToday = this.repo.descendants([deckId]).reduce((sum, d) => sum + (done.get(d)?.new ?? 0), 0)
    return planExam({
      cards,
      now,
      tz,
      examDate: deck.exam_date,
      bufferDays,
      currentNewPerDay: deck.new_per_day ?? this.limits().newPerDay,
      newStartedToday,
      maximumInterval: global.maximumInterval
    })
  }

  /** Sets the deck's daily new-card limit to its plan's suggestion, keeping its review limit; refused without one. */
  apply(deckId: string, tz: number, bufferDays = EXAM_BUFFER_DEFAULT): Deck {
    const plan = this.plan(deckId, tz, bufferDays)
    if (!plan) throw new Error('This deck has no exam date to plan for')
    if (plan.suggestedNewPerDay === null)
      throw new Error(plan.status === 'upcoming' ? 'Every card in this deck has been started: there is no limit to suggest' : 'The exam date is not in the future: there is no limit to suggest')
    const deck = this.repo.getDeck(deckId)!
    return this.repo.setDeckLimits(deckId, { newPerDay: plan.suggestedNewPerDay, reviewsPerDay: deck.reviews_per_day })
  }
}
