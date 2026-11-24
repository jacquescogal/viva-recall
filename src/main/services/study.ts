import type { Decision, Grade, MarkRow, ReviewLogRow, StudyItem } from '@shared/types'
import type { Repo } from '../db/repo'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { localDate, localDayEndIso } from '../domain/stats'
import { MarkerError } from '../marker/marker'
import type { MarkingService } from './marking'

export type SubmitResult =
  | { kind: 'manual'; answerKey: string }
  | { kind: 'marked'; mark: MarkRow; decision: Decision; log: ReviewLogRow | null; answerKey: string }
  | { kind: 'marker_error'; message: string }

export class StudyService {
  constructor(
    private repo: Repo,
    private marking: MarkingService,
    private scheduler: Scheduler,
    private now: () => Date = () => new Date()
  ) {}

  /**
   * Ready cards due now, ordered by due date. With `aheadTo` (a local YYYY-MM-DD, today or later), a
   * study-ahead queue: everything due by the end of that day, overdue cards first. An empty selection means
   * every effectively active deck; each selected deck includes its subdecks that share its effective state, and
   * archived decks are never included.
   */
  due(selected: string[], aheadTo?: string, tz = 0): StudyItem[] {
    const now = this.now()
    const deckIds = this.repo.studyDecks(selected)
    if (!aheadTo) return this.repo.dueCards(deckIds, now.toISOString())
    if (aheadTo < localDate(now, tz)) throw new Error('Study ahead needs today or a later date')
    return this.repo.dueCards(deckIds, localDayEndIso(aheadTo, tz))
  }

  /** `thinkMs` is question shown → submit, measured by the renderer. */
  async submit(cardId: string, answer: string, thinkMs: number | null = null): Promise<SubmitResult> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    if (card.status !== 'ready') throw new Error('card is not ready for study')
    if (this.repo.getDeck(card.deck_id)?.effective_state === 'archived') throw new Error('this card’s deck is archived')
    if (card.manual_marking) return { kind: 'manual', answerKey: card.answer }
    try {
      const { mark, decision } = await this.marking.markStudyAnswer(cardId, answer, thinkMs)
      const grade = ratingForVerdict(decision.verdict)
      const log = grade ? this.scheduler.apply(cardId, grade, 'auto', mark.id, new Date(), mark.answer_ms) : null
      return { kind: 'marked', mark, decision, log, answerKey: card.answer }
    } catch (e) {
      if (e instanceof MarkerError) return { kind: 'marker_error', message: e.message }
      throw e
    }
  }

  /** One-tap Easy after a correct verdict: replaces the Good rating. */
  upgradeEasy(logId: string): ReviewLogRow {
    return this.scheduler.override(logId, 4, 'auto')
  }

  manualRate(cardId: string, grade: Grade, thinkMs: number | null = null): ReviewLogRow {
    return this.scheduler.apply(cardId, grade, 'manual', null, new Date(), thinkMs)
  }

  /**
   * Self-rating an unsure mark, or an answer the marker could not mark. A mark already holds the
   * answer's duration (time spent choosing the rating is not counted); otherwise `thinkMs` is used.
   */
  selfRate(cardId: string, markId: string | null, grade: Grade, thinkMs: number | null = null): ReviewLogRow {
    let answerMs = thinkMs
    if (markId) {
      const existing = this.repo.findReviewLogByMark(markId)
      if (existing) throw new Error('this mark already has a rating')
      answerMs = this.repo.getMark(markId)?.answer_ms ?? null
    }
    return this.scheduler.apply(cardId, grade, 'self_rated_unsure', markId, new Date(), answerMs)
  }
}
