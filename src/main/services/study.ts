import { addDays } from '@shared/dates'
import { DEFAULT_LEECH } from '@shared/leech'
import type { DailyLimits, Decision, Grade, HeldBack, LeechOutcome, MarkRow, McqOptions, ReviewLogRow, StudyItem } from '@shared/types'
import type { Repo } from '../db/repo'
import { leechOutcome, withPinned, type LeechSource } from '../domain/leech'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { markChoice, shuffleOptions } from '../domain/mcq'
import { localDate, localDayEndIso, localDayStart } from '../domain/stats'
import { admit, DEFAULT_LIMITS, kindOfState } from '../domain/limits'
import { MarkerError } from '../marker/marker'
import type { MarkingService } from './marking'

/** The siblings in the rated card's note that the rating buried until the next local day (none without a rating). */
export interface SiblingBurial {
  buriedSiblings: string[]
}

/** A rated result also says whether the rating made the card a leech (see `LeechOutcome`). */
export type SubmitResult =
  | { kind: 'manual'; answerKey: string }
  | ({ kind: 'marked'; mark: MarkRow; decision: Decision; log: ReviewLogRow | null; answerKey: string } & LeechOutcome & SiblingBurial)
  | { kind: 'marker_error'; message: string }
  /** A multiple-choice answer, marked by the chosen option. `chosen` and `correct` are option texts. */
  | ({ kind: 'choice'; mark: MarkRow; verdict: 'correct' | 'wrong'; log: ReviewLogRow; chosen: string; correct: string } & LeechOutcome & SiblingBurial)

/** A manual or self rating's result: the new log entry, what it did to the card's leech status and the siblings it buried. */
export type RateResult = ReviewLogRow & LeechOutcome & SiblingBurial

/**
 * At most one card per note, in the given order: of a note's cards only the earliest due is kept (the lower ord on a
 * tie); the others are deferred until a later queue. Standalone cards are all kept. `rank` (lower first) is compared
 * before the due date: today's limited queue ranks new cards last, so a refused new card never hides a due review.
 */
export function onePerNote<T extends { card: StudyItem['card']; due_at: string }>(items: T[], rank: (it: T) => number = () => 0): T[] {
  const best = new Map<string, T>()
  for (const it of items) {
    const note = it.card.note
    if (!note) continue
    const cur = best.get(note.id)
    const d = cur ? rank(it) - rank(cur) : -1
    if (!cur || d < 0 || (d === 0 && (it.due_at < cur.due_at || (it.due_at === cur.due_at && note.ord < cur.card.note!.ord)))) best.set(note.id, it)
  }
  return items.filter((it) => !it.card.note || best.get(it.card.note.id) === it)
}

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
  // Deferred siblings are dropped before the limits, so they use no allowance and are not held back. A note's new
  // card ranks after its reviews and learning cards, so the new-card limit can't hide a sibling's due review.
  const due = onePerNote(repo.dueCards(deckIds, nowIso), (it) => (kindOfState(states.get(it.card.id)) === 'new' ? 1 : 0))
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
   * In the same transaction, buries the card's siblings due before the next local day start (by `tz`) until then.
   */
  private rated(apply: () => ReviewLogRow, tz: number): { log: ReviewLogRow; outcome: LeechOutcome; buriedSiblings: string[] } {
    return withPinned(this.leech, () => {
      const { log, buriedSiblings } = this.repo.tx(() => {
        const log = apply()
        const until = new Date(localDayStart(addDays(localDate(this.now(), tz), 1), tz)).toISOString()
        const buriedSiblings = this.repo.dueSiblingIds(log.card_id, until)
        if (buriedSiblings.length) this.repo.setBuried(buriedSiblings, until, log.id)
        return { log, buriedSiblings }
      })
      return { log, outcome: leechOutcome(this.repo, log, this.leech().threshold), buriedSiblings }
    })
  }

  /**
   * Ready cards due now, ordered by due date. With `aheadTo` (a local YYYY-MM-DD, today or later), a
   * study-ahead queue: everything due by the end of that day, overdue cards first. An empty selection means
   * every effectively active deck; each selected deck includes its subdecks that share its effective state, and
   * archived decks are never included. Multiple-choice items carry their options in a fresh random order each
   * time a queue is built. A normal queue is limited by each deck's daily limits (see `todayQueue`); study-ahead
   * queues and `ignoreLimits` are not. Every queue holds at most one card per note (see `onePerNote`).
   */
  due(selected: string[], aheadTo?: string, tz = 0, opts: { ignoreLimits?: boolean } = {}): StudyItem[] {
    const now = this.now()
    if (aheadTo && aheadTo < localDate(now, tz)) throw new Error('Study ahead needs today or a later date')
    const items: StudyItem[] =
      aheadTo || opts.ignoreLimits
        ? onePerNote(this.repo.dueCards(this.repo.studyDecks(selected), aheadTo ? localDayEndIso(aheadTo, tz) : now.toISOString()))
        : todayQueue(this.repo, selected, now, tz, this.limits()).items
    return items.map((it) => (it.card.mcq ? { ...it, choices: shuffleOptions(it.card.mcq.options, this.random) } : it))
  }

  /** `thinkMs` is question shown → submit, measured by the renderer; `tz` (its getTimezoneOffset()) dates sibling burials. */
  async submit(cardId: string, answer: string, thinkMs: number | null = null, tz = 0): Promise<SubmitResult> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    if (card.status !== 'ready') throw new Error('card is not ready for study')
    this.assertStudyable(card)
    if (card.kind === 'mcq') return this.submitChoice(card.id, card.mcq!, answer, thinkMs, tz)
    if (card.manual_marking) return { kind: 'manual', answerKey: card.answer }
    try {
      const { mark, decision } = await this.marking.markStudyAnswer(cardId, answer, thinkMs)
      const grade = ratingForVerdict(decision.verdict)
      const r = grade ? this.rated(() => this.scheduler.apply(cardId, grade, 'auto', mark.id, new Date(), mark.answer_ms), tz) : null
      return { kind: 'marked', mark, decision, log: r?.log ?? null, answerKey: card.answer, ...(r?.outcome ?? {}), buriedSiblings: r?.buriedSiblings ?? [] }
    } catch (e) {
      if (e instanceof MarkerError) return { kind: 'marker_error', message: e.message }
      throw e
    }
  }

  /**
   * Multiple choice: marked by the chosen option's identity, no marker request. The mark has no check
   * set or marker profile; its time is the thinking time alone (marking is instant).
   */
  private submitChoice(cardId: string, mcq: McqOptions, chosenText: string, thinkMs: number | null, tz: number): SubmitResult {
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
    const { log, outcome, buriedSiblings } = this.rated(() => this.scheduler.apply(cardId, m.rating, 'auto', mark.id, new Date(), answerMs), tz)
    return {
      kind: 'choice',
      mark,
      verdict: m.verdict,
      log,
      chosen: mcq.options[m.chosen],
      correct: mcq.options[m.correct],
      ...outcome,
      buriedSiblings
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

  /**
   * One-tap Easy after a correct verdict: replaces the Good rating. It buries no more siblings; those the Good rating
   * buried are recorded against the replacement, so undoing it unburies them.
   */
  upgradeEasy(logId: string): ReviewLogRow {
    const log = this.repo.getReviewLog(logId)
    if (log) this.assertCardStudyable(log.card_id)
    return this.repo.tx(() => {
      const replacement = this.scheduler.override(logId, 4, 'auto')
      this.repo.moveBuriedBy(logId, replacement.id)
      return replacement
    })
  }

  /**
   * Undo the card's latest rating (see `Scheduler.undo`). Also refused when the card's deck is archived, or when
   * the rating's mark was disputed: an appeal decides that mark's rating, so undo stops there. A suspended card's
   * rating can be undone (undo never queues it, and a rating that led to an automatic suspension must be undoable).
   * Unburies the siblings the rating buried, unless they were buried or unburied by hand since.
   */
  undo(logId: string): { due_at: string } {
    const log = this.repo.getReviewLog(logId)
    if (!log) throw new Error('This rating no longer exists, so it can’t be undone')
    this.assertCardStudyable(log.card_id, { allowSuspended: true })
    if (log.mark_id && this.repo.listAppealsForCard(log.card_id).some((a) => a.mark_id === log.mark_id)) {
      throw new Error('This rating can’t be undone because its answer was disputed')
    }
    return this.repo.tx(() => {
      const restored = this.scheduler.undo(logId, this.now())
      const siblings = this.repo.cardsBuriedBy(logId)
      if (siblings.length) this.repo.setBuried(siblings, null)
      return restored
    })
  }

  manualRate(cardId: string, grade: Grade, thinkMs: number | null = null, tz = 0): RateResult {
    this.assertCardStudyable(cardId)
    const { log, outcome, buriedSiblings } = this.rated(() => this.scheduler.apply(cardId, grade, 'manual', null, new Date(), thinkMs), tz)
    return { ...log, ...outcome, buriedSiblings }
  }

  /**
   * Self-rating an unsure mark, or an answer the marker could not mark. A mark already holds the
   * answer's duration (time spent choosing the rating is not counted); otherwise `thinkMs` is used.
   * Refused for a mark that isn't unsure (an undone correct or wrong mark has no live rating, but its verdict
   * decides it) or that already has a live rating.
   */
  selfRate(cardId: string, markId: string | null, grade: Grade, thinkMs: number | null = null, tz = 0): RateResult {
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
    const { log, outcome, buriedSiblings } = this.rated(() => this.scheduler.apply(cardId, grade, 'self_rated_unsure', markId, new Date(), answerMs), tz)
    return { ...log, ...outcome, buriedSiblings }
  }
}
