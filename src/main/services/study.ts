import type { Decision, Grade, MarkRow, McqOptions, ReviewLogRow, StudyItem } from '@shared/types'
import type { Repo } from '../db/repo'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { markChoice, shuffleOptions } from '../domain/mcq'
import { localDate, localDayEndIso } from '../domain/stats'
import { MarkerError } from '../marker/marker'
import type { MarkingService } from './marking'

export type SubmitResult =
  | { kind: 'manual'; answerKey: string }
  | { kind: 'marked'; mark: MarkRow; decision: Decision; log: ReviewLogRow | null; answerKey: string }
  | { kind: 'marker_error'; message: string }
  /** A multiple-choice answer, marked by the chosen option. `chosen` and `correct` are option texts. */
  | { kind: 'choice'; mark: MarkRow; verdict: 'correct' | 'wrong'; log: ReviewLogRow; chosen: string; correct: string }

export class StudyService {
  constructor(
    private repo: Repo,
    private marking: MarkingService,
    private scheduler: Scheduler,
    private now: () => Date = () => new Date(),
    private random: () => number = Math.random
  ) {}

  /**
   * Ready cards due now, ordered by due date. With `aheadTo` (a local YYYY-MM-DD, today or later), a
   * study-ahead queue: everything due by the end of that day, overdue cards first. An empty selection means
   * every effectively active deck; each selected deck includes its subdecks that share its effective state, and
   * archived decks are never included. Multiple-choice items carry their options in a fresh random order each
   * time a queue is built.
   */
  due(selected: string[], aheadTo?: string, tz = 0): StudyItem[] {
    const now = this.now()
    const deckIds = this.repo.studyDecks(selected)
    if (aheadTo && aheadTo < localDate(now, tz)) throw new Error('Study ahead needs today or a later date')
    const items: StudyItem[] = this.repo.dueCards(deckIds, aheadTo ? localDayEndIso(aheadTo, tz) : now.toISOString())
    return items.map((it) => (it.card.mcq ? { ...it, choices: shuffleOptions(it.card.mcq.options, this.random) } : it))
  }

  /** `thinkMs` is question shown → submit, measured by the renderer. */
  async submit(cardId: string, answer: string, thinkMs: number | null = null): Promise<SubmitResult> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    if (card.status !== 'ready') throw new Error('card is not ready for study')
    this.assertStudyable(card.deck_id)
    if (card.kind === 'mcq') return this.submitChoice(card.id, card.mcq!, answer, thinkMs)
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

  /**
   * Multiple choice: marked by the chosen option's identity, no marker request. The mark has no check
   * set or marker profile; its time is the thinking time alone (marking is instant).
   */
  private submitChoice(cardId: string, mcq: McqOptions, chosenText: string, thinkMs: number | null): SubmitResult {
    const m = markChoice(mcq, chosenText)
    const answerMs = thinkMs === null ? null : Math.round(thinkMs)
    const mark = this.repo.insertMark({
      card_id: cardId,
      check_set_id: null,
      marker_profile_id: null,
      learner_answer: mcq.options[m.chosen],
      results: {},
      verdict: m.verdict,
      subtype: null,
      reason: m.reason,
      answer_ms: answerMs
    })
    const log = this.scheduler.apply(cardId, m.rating, 'auto', mark.id, new Date(), answerMs)
    return { kind: 'choice', mark, verdict: m.verdict, log, chosen: mcq.options[m.chosen], correct: mcq.options[m.correct] }
  }

  /** Cards in an effectively archived deck can't be rated in any way (their deck may be archived mid-session). */
  private assertStudyable(deckId: string): void {
    if (this.repo.getDeck(deckId)?.effective_state === 'archived') throw new Error('this card’s deck is archived')
  }
  private assertCardStudyable(cardId: string): void {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    this.assertStudyable(card.deck_id)
  }

  /** One-tap Easy after a correct verdict: replaces the Good rating. */
  upgradeEasy(logId: string): ReviewLogRow {
    const log = this.repo.getReviewLog(logId)
    if (log) this.assertCardStudyable(log.card_id)
    return this.scheduler.override(logId, 4, 'auto')
  }

  /**
   * Undo the card's latest rating (see `Scheduler.undo`). Also refused when the card's deck is archived, or when
   * the rating's mark was disputed: an appeal decides that mark's rating, so undo stops there.
   */
  undo(logId: string): { due_at: string } {
    const log = this.repo.getReviewLog(logId)
    if (!log) throw new Error('This rating no longer exists, so it can’t be undone')
    this.assertCardStudyable(log.card_id)
    if (log.mark_id && this.repo.listAppealsForCard(log.card_id).some((a) => a.mark_id === log.mark_id)) {
      throw new Error('This rating can’t be undone because its answer was disputed')
    }
    return this.scheduler.undo(logId, this.now())
  }

  manualRate(cardId: string, grade: Grade, thinkMs: number | null = null): ReviewLogRow {
    this.assertCardStudyable(cardId)
    return this.scheduler.apply(cardId, grade, 'manual', null, new Date(), thinkMs)
  }

  /**
   * Self-rating an unsure mark, or an answer the marker could not mark. A mark already holds the
   * answer's duration (time spent choosing the rating is not counted); otherwise `thinkMs` is used.
   */
  selfRate(cardId: string, markId: string | null, grade: Grade, thinkMs: number | null = null): ReviewLogRow {
    this.assertCardStudyable(cardId)
    let answerMs = thinkMs
    if (markId) {
      const existing = this.repo.findReviewLogByMark(markId)
      if (existing) throw new Error('this mark already has a rating')
      answerMs = this.repo.getMark(markId)?.answer_ms ?? null
    }
    return this.scheduler.apply(cardId, grade, 'self_rated_unsure', markId, new Date(), answerMs)
  }
}
