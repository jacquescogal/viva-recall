import type { ExamAnswerReply, ExamDeck, ExamDetail, ExamMarkProgress, ExamQuestion, ExamResult, MarkerProfile, Verdict } from '@shared/types'
import type { ExamAnswerRow, ExamQuestionInput, ExamSessionRow, Repo } from '../db/repo'
import { isOption, markChoice, optionIndex, shuffleOptions } from '../domain/mcq'
import type { Marker } from '../marker/marker'
import { markWith, thresholdsOf } from './marking'

export const NOT_ANSWERED = 'not answered'
export const NOT_MARKED = 'not marked yet'
const UNCALIBRATED = 'The active marker is not calibrated. Run calibration first.'

/**
 * Practice exams: a random sample of ready cards from the chosen decks, due or not, marked like study
 * but never written to marks, the FSRS schedule or the review log (this service has no scheduler and
 * never inserts marks). Answers are only saved during the exam and marked once it is submitted.
 */
export class ExamService {
  /** The marking run of each exam being marked, so concurrent submits share it. */
  private marking = new Map<string, Promise<void>>()

  constructor(
    private repo: Repo,
    private markerFactory: () => Marker,
    private profileFactory: () => Promise<MarkerProfile | undefined>,
    private now: () => Date = () => new Date(),
    private random: () => number = Math.random
  ) {}

  /**
   * Starts an exam of up to `size` distinct cards (all eligible cards when there are fewer). `selected`
   * follows the study rules: empty = every effectively active deck, subdecks included, archived never.
   */
  async start(selected: string[], size: number, timeLimitMs: number | null = null): Promise<ExamDetail> {
    if (!Number.isInteger(size) || size < 1) throw new Error('An exam needs at least one question')
    if (timeLimitMs !== null && !(timeLimitMs > 0)) throw new Error('The time limit must be positive')
    const startedAt = this.now()
    const pool = this.repo.examCandidates(this.repo.studyDecks(selected))
    if (!pool.length) throw new Error('There are no cards to examine in the chosen decks')
    // Partial Fisher–Yates: the first `n` entries become a uniform random sample.
    const n = Math.min(size, pool.length)
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(this.random() * (pool.length - i))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    const sample = pool.slice(0, n)
    if (sample.some((c) => c.kind !== 'mcq') && !(await this.profileFactory())) throw new Error(UNCALIBRATED)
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
        : { card_id: c.id, kind: 'free', question: c.question, answer_key: c.answer, check_set_id: c.active_check_set_id, mcq: null, choices: null }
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
    if (this.expired(session, arrived)) {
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
   * Submits the exam, then marks every saved answer that has no verdict yet, one at a time in position
   * order; unanswered questions count as wrong. Answers marked before (older exams) keep their marks.
   * A failed mark is recorded on its answer and the exam stays submitted; calling this again on the
   * submitted exam retries just those. Concurrent calls share one marking run, so each answer is marked
   * once. `onProgress` hears about each answer as it is marked (for a live marking screen).
   */
  async finish(examId: string, onProgress?: (p: ExamMarkProgress) => void): Promise<ExamDetail> {
    const session = this.session(examId)
    if (!session.finished_at) {
      const now = this.now()
      // Finished late (e.g. after a restart): it ended at the deadline.
      const at = this.expired(session, now) ? deadlineOf(session)! : now.toISOString()
      this.repo.finishExam(examId, at, NOT_ANSWERED)
    }
    let run = this.marking.get(examId)
    if (!run) {
      run = this.markSaved(examId, onProgress).finally(() => this.marking.delete(examId))
      this.marking.set(examId, run)
    }
    await run
    return this.get(examId)
  }

  private async markSaved(examId: string, onProgress?: (p: ExamMarkProgress) => void): Promise<void> {
    const pending = this.repo.examAnswers(examId).filter(isUnmarked)
    if (!pending.length) return
    const needsMarker = pending.some((q) => q.kind !== 'mcq')
    const profile = needsMarker ? await this.profileFactory() : undefined
    let done = 0
    for (const q of pending) {
      let verdict: Verdict | null = null
      let error: string | null = null
      try {
        const m = await this.markOne(q, profile)
        if (this.repo.recordExamMark(examId, q.position, m)) verdict = m.verdict
      } catch (e) {
        error = e instanceof Error ? e.message : String(e)
        this.repo.recordExamMarkError(examId, q.position, error)
      }
      done++
      onProgress?.({ position: q.position, done, total: pending.length, verdict, error })
    }
  }

  private async markOne(q: ExamAnswerRow, profile: MarkerProfile | undefined): Promise<{ verdict: Verdict; reason: string }> {
    if (q.kind === 'mcq') {
      const m = markChoice(q.mcq!, q.answer!)
      return { verdict: m.verdict, reason: m.reason }
    }
    const cs = q.check_set_id ? this.repo.getCheckSet(q.check_set_id) : undefined
    if (!cs) throw new Error('This card’s checks no longer exist, so the answer can’t be marked')
    if (!profile) throw new Error(UNCALIBRATED)
    const { decision } = await markWith(this.markerFactory(), q.question, cs.json, q.answer!, thresholdsOf(profile))
    return { verdict: decision.verdict, reason: decision.reason }
  }

  /** One exam. A running exam past its deadline is finished first. */
  get(examId: string): ExamDetail {
    this.finishIfExpired(this.session(examId))
    return this.detail(this.session(examId))
  }

  /** Every exam, newest first. Expired running exams are finished first. */
  list(): ExamDetail[] {
    for (const s of this.repo.listExamSessions()) this.finishIfExpired(s)
    return this.repo.listExamSessions().map((s) => this.detail(s))
  }

  private session(examId: string): ExamSessionRow {
    const s = this.repo.getExamSession(examId)
    if (!s) throw new Error('exam not found')
    return s
  }

  private expired(s: ExamSessionRow, at: Date): boolean {
    const d = deadlineOf(s)
    return d !== null && at.getTime() > Date.parse(d)
  }

  private finishIfExpired(s: ExamSessionRow): void {
    if (!s.finished_at && this.expired(s, this.now())) this.repo.finishExam(s.id, deadlineOf(s)!, NOT_ANSWERED)
  }

  private detail(s: ExamSessionRow): ExamDetail {
    const rows = this.repo.examAnswers(s.id)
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
      questions,
      results: s.finished_at ? rows.map(toResult) : null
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

function toResult(r: ExamAnswerRow): ExamResult {
  return {
    ...toQuestion(r),
    learner_answer: r.answer,
    answer_key: r.answer_key,
    verdict: isUnmarked(r) ? null : (r.verdict ?? 'wrong'),
    reason: r.reason ?? (isUnmarked(r) ? NOT_MARKED : NOT_ANSWERED),
    answer_ms: r.answer_ms,
    mark_error: isUnmarked(r) ? r.mark_error : null
  }
}
