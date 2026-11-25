import type { ExamAnswerReply, ExamDeck, ExamDetail, ExamQuestion, ExamResult, MarkerProfile, Verdict } from '@shared/types'
import type { ExamAnswerRow, ExamQuestionInput, ExamSessionRow, Repo } from '../db/repo'
import { markChoice, shuffleOptions } from '../domain/mcq'
import { MarkerError, type Marker } from '../marker/marker'
import { markWith, thresholdsOf } from './marking'

export const NOT_ANSWERED = 'not answered'
const UNCALIBRATED = 'The active marker is not calibrated. Run calibration first.'

/**
 * Practice exams: a random sample of ready cards from the chosen decks, due or not, marked like study
 * but never written to marks, the FSRS schedule or the review log (this service has no scheduler and
 * never inserts marks). Verdicts stay hidden until the exam is finished.
 */
export class ExamService {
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
   * Answers the question at `position` (0-based). `thinkMs` is question shown → submit, measured by the
   * renderer. The arrival time is taken before marking, so slow marking can't make a timely answer late.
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
    if (q.answered_at) throw new Error('This question is already answered')

    let marked: { verdict: Verdict; reason: string; answer: string }
    if (q.kind === 'mcq') {
      // Options are snapshotted when the exam starts, so an unknown option is never a card edit.
      const norm = (t: string) => t.trim().toLowerCase()
      if (!q.mcq!.options.some((o) => norm(o) === norm(answer))) throw new Error('That isn’t one of this question’s options.')
      const m = markChoice(q.mcq!, answer)
      marked = { verdict: m.verdict, reason: m.reason, answer: q.mcq!.options[m.chosen] }
    } else {
      const cs = q.check_set_id ? this.repo.getCheckSet(q.check_set_id) : undefined
      if (!cs) throw new Error('This card’s checks no longer exist, so the answer can’t be marked')
      try {
        const profile = await this.profileFactory()
        if (!profile) throw new Error(UNCALIBRATED)
        const { decision } = await markWith(this.markerFactory(), q.question, cs.json, answer, thresholdsOf(profile))
        marked = { verdict: decision.verdict, reason: decision.reason, answer }
      } catch (e) {
        if (e instanceof MarkerError) return { kind: 'marker_error', message: e.message }
        throw e
      }
    }
    const write = { ...marked, answer_ms: thinkMs === null ? null : Math.round(thinkMs), answered_at: arrived.toISOString() }
    if (!this.repo.recordExamAnswer(examId, position, write)) {
      const now = this.session(examId)
      if (now.finished_at) {
        // The deadline passed while this answer was being marked, and something finished the exam. The
        // answer arrived in time (checked above), so it still counts.
        if (!finishedAtDeadline(now)) throw new Error('This exam is finished')
        if (!this.repo.recordExamAnswerAfterFinish(examId, position, write)) throw new Error('This question is already answered')
      } else {
        throw new Error('This question is already answered')
      }
    }
    const answered = this.repo.examAnswers(examId).filter((a) => a.answered_at).length
    return { kind: 'recorded', answered, size: session.size }
  }

  /** Scores the exam; unanswered questions count as wrong. Finishing a finished exam changes nothing. */
  finish(examId: string): ExamDetail {
    const session = this.session(examId)
    if (!session.finished_at) {
      const now = this.now()
      // Finished late (e.g. after a restart): it ended at the deadline.
      const at = this.expired(session, now) ? deadlineOf(session)! : now.toISOString()
      this.repo.finishExam(examId, at, NOT_ANSWERED)
    }
    return this.get(examId)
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

function toQuestion(r: ExamAnswerRow): ExamQuestion {
  return { position: r.position, card_id: r.card_id, kind: r.kind, question: r.question, choices: r.choices, answered: r.answered_at !== null }
}

function toResult(r: ExamAnswerRow): ExamResult {
  return {
    ...toQuestion(r),
    learner_answer: r.answer,
    answer_key: r.answer_key,
    verdict: r.verdict ?? 'wrong',
    reason: r.reason ?? NOT_ANSWERED,
    answer_ms: r.answer_ms
  }
}
