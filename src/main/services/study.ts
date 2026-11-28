import { DEFAULT_LEECH } from '@shared/leech'
import type { DailyLimits, Decision, Grade, HeldBack, LeechOutcome, MarkRow, McqOptions, ReviewLogRow, StudyItem } from '@shared/types'
import type { Repo } from '../db/repo'
import { leechOutcome, withPinned, type LeechSource } from '../domain/leech'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { markChoice, shuffleOptions } from '../domain/mcq'
import { pickQuestion } from '../domain/variants'
import { localDate, localDayEndIso, localDayStart } from '../domain/stats'
import { admit, DEFAULT_LIMITS, kindOfState } from '../domain/limits'
import { MarkerError } from '../marker/marker'
import type { MarkingService } from './marking'

/** A rated result also says whether the rating made the card a leech (see `LeechOutcome`). */
export type SubmitResult =
  | { kind: 'manual'; answerKey: string }
  | ({ kind: 'marked'; mark: MarkRow; decision: Decision; log: ReviewLogRow | null; answerKey: string } & LeechOutcome)
  | { kind: 'marker_error'; message: string }
  /** A multiple-choice answer, marked by the chosen option. `chosen` and `correct` are option texts. */
  | ({ kind: 'choice'; mark: MarkRow; verdict: 'correct' | 'wrong'; log: ReviewLogRow; chosen: string; correct: string } & LeechOutcome)

/** A manual or self rating's result: the new log entry and what it did to the card's leech status. */
export type RateResult = ReviewLogRow & LeechOutcome

/**
 * Today's limited queue for a selection: the ready cards due now that the daily limits admit, in due order, and the
 * due new/review cards they hold back. Shared by the study queue and the statistics so their counts agree.
 */
export function todayQueue(
  repo: Repo,
  selected: string[],
  now: Date,
  tz: number,
  global: DailyLimits
): { items: { card: StudyItem['card']; due_at: string }[]; heldBack: HeldBack } {
  const deckIds = repo.studyDecks(selected)
  const nowIso = now.toISOString()
  const states = repo.dueCardStates(deckIds, nowIso)
  const due = repo.dueCards(deckIds, nowIso)
  if (!due.length) return { items: [], heldBack: { new: 0, review: 0 } }
  const decks = repo.listDecks({ includeArchived: true })
  const known = new Set(decks.map((d) => d.id))
  const roots = selected.filter((d) => known.has(d))
  const { admitted, heldBack } = admit({
    candidates: due.map((item) => ({ cardId: item.card.id, deckId: item.card.deck_id, kind: kindOfState(states.get(item.card.id)), item })),
    parents: new Map(decks.map((d) => [d.id, d.parent_id])),
    overrides: new Map(decks.map((d) => [d.id, { newPerDay: d.new_per_day ?? null, reviewsPerDay: d.reviews_per_day ?? null }])),
    global,
    doneToday: repo.reviewsDoneSince(new Date(localDayStart(localDate(now, tz), tz)).toISOString()),
    roots: selected.length ? new Set(roots) : null
  })
  return { items: admitted.map((c) => c.item), heldBack }
}

export class StudyService {
  constructor(
    private repo: Repo,
    private marking: MarkingService,
    private scheduler: Scheduler,
    private now: () => Date = () => new Date(),
    private random: () => number = Math.random,
    private limits: () => DailyLimits = () => DEFAULT_LIMITS,
    private leech: LeechSource = () => DEFAULT_LEECH
  ) {}

  /**
   * Applies a rating and says what it did to the card's leech status, with the leech settings read once for both.
   * Only the rated card changes.
   */
  private rated(apply: () => ReviewLogRow): { log: ReviewLogRow; outcome: LeechOutcome } {
    return withPinned(this.leech, () => {
      const log = apply()
      return { log, outcome: leechOutcome(this.repo, log, this.leech().threshold) }
    })
  }

  /**
   * Ready cards due now, ordered by due date. With `aheadTo` (a local YYYY-MM-DD, today or later), a
   * study-ahead queue: everything due by the end of that day, overdue cards first. An empty selection means
   * every effectively active deck; each selected deck includes its subdecks that share its effective state, and
   * archived decks are never included. Multiple-choice items carry their options in a fresh random order each
   * time a queue is built. A normal queue is limited by each deck's daily limits (see `todayQueue`); study-ahead
   * queues and `ignoreLimits` are not. Each item says which reworded question it asks, if any (see `pickQuestion`):
   * never on a card's first showing, never a stale one.
   */
  due(selected: string[], aheadTo?: string, tz = 0, opts: { ignoreLimits?: boolean } = {}): StudyItem[] {
    const now = this.now()
    if (aheadTo && aheadTo < localDate(now, tz)) throw new Error('Study ahead needs today or a later date')
    const items: StudyItem[] =
      aheadTo || opts.ignoreLimits
        ? this.repo.dueCards(this.repo.studyDecks(selected), aheadTo ? localDayEndIso(aheadTo, tz) : now.toISOString())
        : todayQueue(this.repo, selected, now, tz, this.limits()).items
    const ids = items.map((it) => it.card.id)
    const variants = this.repo.variantsFor(ids)
    const firstShowing = this.repo.newCardIds(ids)
    return items.map((it) => {
      if (it.card.mcq) return { ...it, choices: shuffleOptions(it.card.mcq.options, this.random) }
      const { variant } = pickQuestion(it.card, variants.get(it.card.id) ?? [], firstShowing.has(it.card.id), this.random)
      return variant ? { ...it, variant: { id: variant.id, text: variant.text } } : it
    })
  }

  /**
   * The question a study answer was given to: the reworded question `variantId` (as the Study screen showed it, so
   * even if it has gone stale since), or the card's question. A reworded question deleted since falls back to the
   * card's question.
   */
  private questionShown(card: { id: string; question: string }, variantId: string | null): string {
    if (!variantId) return card.question
    const v = this.repo.getVariant(variantId)
    if (!v) return card.question
    if (v.card_id !== card.id) throw new Error('That reworded question belongs to another card')
    return v.text
  }

  /**
   * `thinkMs` is question shown → submit, measured by the renderer. `variantId` is the reworded question the item
   * asked (its `variant`), or null for the card's question.
   */
  async submit(cardId: string, answer: string, thinkMs: number | null = null, variantId: string | null = null): Promise<SubmitResult> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    if (card.status !== 'ready') throw new Error('card is not ready for study')
    this.assertStudyable(card)
    if (card.kind === 'mcq') return this.submitChoice(card.id, card.question, card.mcq!, answer, thinkMs)
    if (card.manual_marking) return { kind: 'manual', answerKey: card.answer }
    try {
      const shown = this.questionShown(card, variantId)
      const { mark, decision } = await this.marking.markStudyAnswer(cardId, answer, thinkMs, shown)
      const grade = ratingForVerdict(decision.verdict)
      const r = grade ? this.rated(() => this.scheduler.apply(cardId, grade, 'auto', mark.id, new Date(), mark.answer_ms)) : null
      return { kind: 'marked', mark, decision, log: r?.log ?? null, answerKey: card.answer, ...(r?.outcome ?? {}) }
    } catch (e) {
      if (e instanceof MarkerError) return { kind: 'marker_error', message: e.message }
      throw e
    }
  }

  /**
   * Multiple choice: marked by the chosen option's identity, no marker request. The mark has no check
   * set or marker profile; its time is the thinking time alone (marking is instant).
   */
  private submitChoice(cardId: string, question: string, mcq: McqOptions, chosenText: string, thinkMs: number | null): SubmitResult {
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
      answer_ms: answerMs,
      question_shown: question
    })
    const { log, outcome } = this.rated(() => this.scheduler.apply(cardId, m.rating, 'auto', mark.id, new Date(), answerMs))
    return {
      kind: 'choice',
      mark,
      verdict: m.verdict,
      log,
      chosen: mcq.options[m.chosen],
      correct: mcq.options[m.correct],
      ...outcome
    }
  }

  /**
   * Suspended cards, and cards in an effectively archived deck, can't be rated in any way (the card may be
   * suspended or its deck archived mid-session). Buried cards can.
   */
  private assertStudyable(card: { deck_id: string; suspended: string | null }, opts: { allowSuspended?: boolean } = {}): void {
    if (card.suspended && !opts.allowSuspended) throw new Error('this card is suspended')
    if (this.repo.getDeck(card.deck_id)?.effective_state === 'archived') throw new Error('this card’s deck is archived')
  }
  private assertCardStudyable(cardId: string, opts: { allowSuspended?: boolean } = {}): void {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    this.assertStudyable(card, opts)
  }

  /** One-tap Easy after a correct verdict: replaces the Good rating. */
  upgradeEasy(logId: string): ReviewLogRow {
    const log = this.repo.getReviewLog(logId)
    if (log) this.assertCardStudyable(log.card_id)
    return this.scheduler.override(logId, 4, 'auto')
  }

  /**
   * Undo the card's latest rating (see `Scheduler.undo`). Also refused when the card's deck is archived, or when
   * the rating's mark was disputed: an appeal decides that mark's rating, so undo stops there. A suspended card's
   * rating can be undone (undo never queues it, and a rating that led to an automatic suspension must be undoable).
   * Only the rated card changes.
   */
  undo(logId: string): { due_at: string } {
    const log = this.repo.getReviewLog(logId)
    if (!log) throw new Error('This rating no longer exists, so it can’t be undone')
    this.assertCardStudyable(log.card_id, { allowSuspended: true })
    if (log.mark_id && this.repo.listAppealsForCard(log.card_id).some((a) => a.mark_id === log.mark_id)) {
      throw new Error('This rating can’t be undone because its answer was disputed')
    }
    return this.scheduler.undo(logId, this.now())
  }

  manualRate(cardId: string, grade: Grade, thinkMs: number | null = null): RateResult {
    this.assertCardStudyable(cardId)
    const { log, outcome } = this.rated(() => this.scheduler.apply(cardId, grade, 'manual', null, new Date(), thinkMs))
    return { ...log, ...outcome }
  }

  /**
   * Self-rating an unsure mark, or an answer the marker could not mark. A mark already holds the
   * answer's duration (time spent choosing the rating is not counted); otherwise `thinkMs` is used.
   * Refused for a mark that isn't unsure (an undone correct or wrong mark has no live rating, but its verdict
   * decides it) or that already has a live rating.
   */
  selfRate(cardId: string, markId: string | null, grade: Grade, thinkMs: number | null = null): RateResult {
    this.assertCardStudyable(cardId)
    let answerMs = thinkMs
    if (markId) {
      const mark = this.repo.getMark(markId)
      if (!mark) throw new Error('mark not found')
      if (mark.verdict !== 'unsure') throw new Error('only an unsure answer can be self-rated')
      const existing = this.repo.findReviewLogByMark(markId)
      if (existing) throw new Error('this mark already has a rating')
      answerMs = mark.answer_ms ?? null
    }
    const { log, outcome } = this.rated(() => this.scheduler.apply(cardId, grade, 'self_rated_unsure', markId, new Date(), answerMs))
    return { ...log, ...outcome }
  }
}
