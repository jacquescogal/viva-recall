import type { Card, CheckResult, ExamAnswerReply, ExamDeck, ExamDetail, ExamMarkProgress, ExamQuestion, ExamResult, MarkerProfile, Verdict } from '@shared/types'
import type { ExamAnswerRow, ExamQuestionInput, ExamSessionRow, Repo } from '../db/repo'
import { isOption, markChoice, optionIndex, shuffleOptions } from '../domain/mcq'
import { pickQuestion } from '../domain/variants'
import type { Marker } from '../marker/marker'
import { undisputable } from './appeals'
import { markWith, thresholdsOf } from './marking'

export const NOT_ANSWERED = 'not answered'
export const NOT_MARKED = 'not marked yet'
/** Most free-text answers marked at once, across every exam. */
export const MARK_CONCURRENCY = 3
/** How long after the deadline an answer to a still-running exam is accepted (a draft saved as time runs out). */
export const GRACE_MS = 5_000
const UNCALIBRATED = 'The active marker is not calibrated. Run calibration first.'

/**
 * Practice exams: a random sample of ready cards from the chosen decks, due or not, each free-text question worded
 * as study words it (see `pickQuestion`) and snapshotted with the exam, marked like study
 * but never written to marks, the FSRS schedule or the review log (this service has no scheduler and
 * never inserts marks). Answers are only saved during the exam and marked once it is submitted, free-text
 * ones in parallel (at most MARK_CONCURRENCY at a time).
 */
export class ExamService {
  /** Per exam, the answers being marked now (by position), so overlapping submits and retries mark each once. */
  private inflight = new Map<string, Map<number, Promise<void>>>()
  private listeners = new Set<(p: ExamMarkProgress) => void>()
  /** Marker requests in flight across every exam, and the jobs waiting for a slot. */
  private active = 0
  private waiting: (() => void)[] = []

  constructor(
    private repo: Repo,
    private markerFactory: () => Marker,
    private profileFactory: () => Promise<MarkerProfile | undefined>,
    private now: () => Date = () => new Date(),
    private random: () => number = Math.random
  ) {}

  /**
   * Starts an exam of up to `size` distinct cards (all eligible cards when there are fewer).
   * `selected` follows the study rules: empty = every effectively active deck, subdecks included, archived never.
   */
  async start(selected: string[], size: number, timeLimitMs: number | null = null): Promise<ExamDetail> {
    if (!Number.isInteger(size) || size < 1) throw new Error('An exam needs at least one question')
    if (timeLimitMs !== null && !(timeLimitMs > 0)) throw new Error('The time limit must be positive')
    const startedAt = this.now()
    const pool = this.repo.examCandidates(this.repo.studyDecks(selected))
    if (!pool.length) throw new Error('There are no cards to examine in the chosen decks')
    // Partial Fisher–Yates: cards are drawn uniformly without replacement until `size` are kept.
    const sample: Card[] = []
    for (let i = 0; i < pool.length && sample.length < size; i++) {
      const j = i + Math.floor(this.random() * (pool.length - i))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
      sample.push(pool[i])
    }
    if (sample.some((c) => c.kind !== 'mcq') && !(await this.profileFactory())) throw new Error(UNCALIBRATED)
    // Free-text questions are worded as study words them (the original or a fresh reworded question), snapshotted.
    const ids = sample.map((c) => c.id)
    const variants = this.repo.variantsFor(ids)
    const firstShowing = this.repo.newCardIds(ids)
    const questions: ExamQuestionInput[] = sample.map((c) =>
      c.kind === 'mcq'
        ? {
            card_id: c.id,
            kind: 'mcq',
            question: c.question,
            answer_key: c.mcq!.options[c.mcq!.correct],
            check_set_id: null,
            mcq: c.mcq,
            choices: shuffleOptions(c.mcq!.options, this.random)
          }
        : {
            card_id: c.id,
            kind: 'free',
            question: pickQuestion(c, variants.get(c.id) ?? [], firstShowing.has(c.id), this.random).question,
            answer_key: c.answer,
            check_set_id: c.active_check_set_id,
            mcq: null,
            choices: null
          }
    )
    const decks: ExamDeck[] = [...new Set(selected)]
      .filter((d) => this.repo.getDeck(d))
      .map((d) => ({ id: d, name: this.repo.deckPath(d) }))
    const examId = this.repo.createExam({ decks, time_limit_ms: timeLimitMs, started_at: startedAt.toISOString(), questions })
    return this.get(examId)
  }

  /**
   * Saves (or replaces) the answer to the question at `position` (0-based). Nothing is marked here: answers
   * are marked once, when the exam is submitted (`finish`). `thinkMs` is question shown → save, measured by
   * the renderer, and adds up over visits.
   */
  async answer(examId: string, position: number, answer: string, thinkMs: number | null = null): Promise<ExamAnswerReply> {
    const arrived = this.now()
    const session = this.session(examId)
    if (session.finished_at) {
      // Finished at its deadline (lazily, or by another late answer): this answer is late too.
      if (finishedAtDeadline(session)) return { kind: 'time_up', exam: this.get(examId) }
      throw new Error('This exam is finished')
    }
    if (this.expired(session, arrived, GRACE_MS)) {
      this.repo.finishExam(examId, deadlineOf(session)!, NOT_ANSWERED)
      return { kind: 'time_up', exam: this.get(examId) }
    }
    const q = this.repo.examAnswers(examId).find((a) => a.position === position)
    if (!q) throw new Error('No such question in this exam')
    let saved = answer
    if (q.kind === 'mcq') {
      // Options are snapshotted when the exam starts, so an unknown option is never a card edit. Stored as the
      // option's own text; whether it's right is only decided at submit.
      if (!isOption(q.mcq!, answer)) throw new Error('That isn’t one of this question’s options.')
      saved = q.mcq!.options[optionIndex(q.mcq!.options, answer)]
    }
    const write = { answer: saved, answer_ms: thinkMs === null ? null : Math.round(thinkMs), answered_at: arrived.toISOString() }
    if (!this.repo.saveExamAnswer(examId, position, write)) throw new Error('This exam is finished')
    const answered = this.repo.examAnswers(examId).filter((a) => a.answered_at).length
    return { kind: 'recorded', answered, size: session.size }
  }

  /** Flags ("come back to this") or unflags a question of a running exam. */
  flag(examId: string, position: number, flagged: boolean): void {
    const session = this.session(examId)
    this.finishIfExpired(session)
    if (!this.repo.examAnswers(examId).some((a) => a.position === position)) throw new Error('No such question in this exam')
    if (!this.repo.setExamFlag(examId, position, flagged)) throw new Error('This exam is finished')
  }

  /**
   * Submits the exam (when it is still running) and marks every saved answer that has no verdict yet;
   * unanswered questions count as wrong. Answers marked before (older exams) keep their marks. A failed
   * mark is recorded on its answer and the exam stays submitted; calling this again retries just those.
   * Answers already being marked are not marked again, so overlapping calls mark each answer once.
   * Resolves once nothing of this exam is being marked; `onProgress` hears each of its marks meanwhile.
   */
  async finish(examId: string, onProgress?: (p: ExamMarkProgress) => void): Promise<ExamDetail> {
    const off = onProgress ? this.onMarkProgress((p) => p.exam_id === examId && onProgress(p)) : undefined
    try {
      this.submit(examId)
      await this.settled(examId)
    } finally {
      off?.()
    }
    return this.get(examId)
  }

  /**
   * Like `finish`, but returns at once: multiple-choice answers are already marked in the reply, free-text
   * ones are marked in the background (see `onMarkProgress`).
   */
  submit(examId: string): ExamDetail {
    const session = this.session(examId)
    if (!session.finished_at) {
      const now = this.now()
      // Finished late (e.g. after a restart): it ended at the deadline.
      const at = this.expired(session, now) ? deadlineOf(session)! : now.toISOString()
      this.repo.finishExam(examId, at, NOT_ANSWERED)
    }
    this.startMarking(examId)
    return this.get(examId)
  }

  /** Marks one unmarked answer of a submitted exam again (after it failed), in the background. */
  retryMark(examId: string, position: number): ExamDetail {
    const session = this.session(examId)
    if (!session.finished_at) throw new Error('This exam has not been submitted')
    if (!this.repo.examAnswers(examId).some((a) => a.position === position)) throw new Error('No such question in this exam')
    this.startMarking(examId, position)
    return this.get(examId)
  }

  /** Hears every answer marked (or failed) in any exam, whichever call started it. Returns the unsubscribe. */
  onMarkProgress(listener: (p: ExamMarkProgress) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Waits until none of the exam's answers is being marked (also ones queued while waiting). */
  private async settled(examId: string): Promise<void> {
    for (let m = this.inflight.get(examId); m?.size; m = this.inflight.get(examId)) await Promise.all(m.values())
  }

  /**
   * Starts marking the exam's unmarked answers (or only `only`) that aren't being marked already: multiple
   * choice at once, free text through the shared limiter. The marker profile is loaded once for the batch.
   */
  private startMarking(examId: string, only?: number): void {
    const flight = this.inflight.get(examId) ?? new Map<number, Promise<void>>()
    this.inflight.set(examId, flight)
    const pending = this.repo
      .examAnswers(examId)
      .filter((q) => isUnmarked(q) && (only === undefined || q.position === only) && !flight.has(q.position))
    let profile: Promise<MarkerProfile | undefined> | undefined
    for (const q of pending) {
      if (q.kind === 'mcq') {
        this.settle(examId, q, () => markChoice(q.mcq!, q.answer!))
        continue
      }
      profile ??= Promise.resolve().then(() => this.profileFactory())
      const p = profile
      const job = this.limited(async () => {
        let m: ExamMark | undefined
        let failure: unknown
        try {
          m = await this.markFree(q, await p)
        } catch (e) {
          failure = e
        }
        flight.delete(q.position)
        if (!flight.size && this.inflight.get(examId) === flight) this.inflight.delete(examId)
        this.settle(examId, q, () => {
          if (!m) throw failure
          return m
        })
      })
      // settle() records every failure itself; the catch only keeps an unexpected one from going unhandled (or
      // from rejecting a caller waiting in settled()).
      flight.set(q.position, job.catch(() => {}))
    }
    // Each job records a failed profile load as its own error; jobs still queued haven't awaited it yet.
    profile?.catch(() => {})
    if (!flight.size) this.inflight.delete(examId)
  }

  /** Records one answer's mark (or the error `mark` throws) and tells every listener. */
  private settle(examId: string, q: ExamAnswerRow, mark: () => ExamMark): void {
    let verdict: Verdict | null = null
    let error: string | null = null
    try {
      const m = mark()
      if (this.repo.recordExamMark(examId, q.position, m)) verdict = m.verdict
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      try {
        this.repo.recordExamMarkError(examId, q.position, error)
      } catch {
        // Can't even record the error (e.g. the database is locked): listeners still hear it, and the answer
        // stays unmarked and not marking, so it can be retried.
      }
    }
    const p: ExamMarkProgress = { exam_id: examId, position: q.position, verdict, error, pending: this.inflight.get(examId)?.size ?? 0 }
    for (const l of [...this.listeners]) {
      try {
        l(p)
      } catch {
        // A listener's failure (e.g. a closed window) must not stop the marking.
      }
    }
  }

  /**
   * Runs `job` once fewer than MARK_CONCURRENCY marker requests are in flight, first come, first served: a job
   * that finishes hands its slot straight to the oldest waiter, so a later caller can't take it first.
   */
  private async limited(job: () => Promise<void>): Promise<void> {
    if (this.active < MARK_CONCURRENCY) this.active++
    else await new Promise<void>((r) => this.waiting.push(r)) // woken holding the slot it was handed
    try {
      await job()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.active--
    }
  }

  private async markFree(q: ExamAnswerRow, profile: MarkerProfile | undefined): Promise<ExamMark> {
    const cs = q.check_set_id ? this.repo.getCheckSet(q.check_set_id) : undefined
    if (!cs) throw new Error('This card’s checks no longer exist, so the answer can’t be marked')
    if (!profile) throw new Error(UNCALIBRATED)
    const { decision, results } = await markWith(this.markerFactory(), q.question, cs.json, q.answer!, thresholdsOf(profile))
    return { verdict: decision.verdict, reason: decision.reason, results }
  }

  /** One exam. A running exam past its deadline is finished first. */
  get(examId: string): ExamDetail {
    this.finishIfExpired(this.session(examId))
    const s = this.session(examId)
    const rows = this.repo.examAnswers(s.id)
    return this.detail(s, rows, this.refs(rows))
  }

  /** Every exam, newest first. Expired running exams are finished first. */
  list(): ExamDetail[] {
    for (const s of this.repo.listExamSessions()) this.finishIfExpired(s)
    const sessions = this.repo.listExamSessions()
    const rows = new Map(sessions.map((s) => [s.id, this.repo.examAnswers(s.id)]))
    const refs = this.refs([...rows.values()].flat())
    return sessions.map((s) => this.detail(s, rows.get(s.id)!, refs))
  }

  /** Which of the answers' cards and check sets still exist: one lookup of each for the whole call. */
  private refs(rows: ExamAnswerRow[]): ExamRefs {
    const cards = this.repo.existingCardIds(rows.map((r) => r.card_id))
    const checkSets = this.repo.existingCheckSetIds(rows.flatMap((r) => (r.check_set_id ? [r.check_set_id] : [])))
    return { card: (id) => cards.has(id), checkSet: (id) => checkSets.has(id) }
  }

  private session(examId: string): ExamSessionRow {
    const s = this.repo.getExamSession(examId)
    if (!s) throw new Error('exam not found')
    return s
  }

  private expired(s: ExamSessionRow, at: Date, graceMs = 0): boolean {
    const d = deadlineOf(s)
    return d !== null && at.getTime() > Date.parse(d) + graceMs
  }

  /** Finishes, at its deadline, a running exam past its deadline and grace window (a draft may still be on its way). */
  private finishIfExpired(s: ExamSessionRow): void {
    if (!s.finished_at && this.expired(s, this.now(), GRACE_MS)) this.repo.finishExam(s.id, deadlineOf(s)!, NOT_ANSWERED)
  }

  private detail(s: ExamSessionRow, rows: ExamAnswerRow[], refs: ExamRefs): ExamDetail {
    const questions = rows.map(toQuestion)
    return {
      id: s.id,
      decks: s.decks,
      size: s.size,
      time_limit_ms: s.time_limit_ms,
      started_at: s.started_at,
      deadline: deadlineOf(s),
      finished_at: s.finished_at,
      score: s.finished_at ? s.score : null,
      answered: questions.filter((q) => q.answered).length,
      unmarked: rows.filter(isUnmarked).length,
      adjusted: !!s.finished_at && rows.some((r) => r.adjusted_from !== null),
      questions,
      results: s.finished_at
        ? rows.map((r) => {
            const marking = this.inflight.get(s.id)?.has(r.position) ?? false
            const disputable = !marking && undisputable(r, refs.card, refs.checkSet) === null
            return toResult(r, marking, disputable)
          })
        : null
    }
  }
}

function deadlineOf(s: ExamSessionRow): string | null {
  return s.time_limit_ms === null ? null : new Date(Date.parse(s.started_at) + s.time_limit_ms).toISOString()
}

/** True when a finished exam ended at its deadline rather than being ended early by the learner. */
function finishedAtDeadline(s: ExamSessionRow): boolean {
  const d = deadlineOf(s)
  return d !== null && s.finished_at === d
}

/** A free-text mark carries its check results; a multiple-choice one doesn't. */
type ExamMark = { verdict: Verdict; reason: string; results?: Record<string, CheckResult> }

/** Whether an exam answer's card and check set still exist (see ExamService.refs). */
type ExamRefs = { card: (id: string) => boolean; checkSet: (id: string) => boolean }

/** A saved answer still waiting for its mark. */
const isUnmarked = (r: ExamAnswerRow): boolean => r.answered_at !== null && r.verdict === null

function toQuestion(r: ExamAnswerRow): ExamQuestion {
  return {
    position: r.position,
    card_id: r.card_id,
    kind: r.kind,
    question: r.question,
    choices: r.choices,
    answered: r.answered_at !== null,
    answer: r.answer,
    flagged: r.flagged
  }
}

function toResult(r: ExamAnswerRow, marking: boolean, disputable: boolean): ExamResult {
  return {
    ...toQuestion(r),
    learner_answer: r.answer,
    answer_key: r.answer_key,
    verdict: isUnmarked(r) ? null : (r.verdict ?? 'wrong'),
    reason: r.reason ?? (isUnmarked(r) ? NOT_MARKED : NOT_ANSWERED),
    answer_ms: r.answer_ms,
    mark_error: isUnmarked(r) ? r.mark_error : null,
    marking,
    adjusted_from: r.adjusted_from,
    disputable
  }
}
