import { shortPath } from '@shared/deckTree'
import type { ExamAnswerReply, ExamDetail } from '@shared/types'

/** Pure rules behind the exam screens: setup input, countdown and which question comes next. */

export const MAX_QUESTIONS = 500
export const MAX_LIMIT_MINUTES = 600

export type ExamSetup = { ok: true; size: number; timeLimitMs: number | null } | { ok: false; error: string }

const WHOLE = /^\d+$/

/** Validates the setup fields: a question count and an optional time limit in whole minutes (blank = none). */
export function parseExamSetup(sizeText: string, limitText: string): ExamSetup {
  const s = sizeText.trim()
  const size = Number(s)
  if (!WHOLE.test(s) || size < 1 || size > MAX_QUESTIONS) {
    return { ok: false, error: `The number of questions must be a whole number from 1 to ${MAX_QUESTIONS}.` }
  }
  const l = limitText.trim()
  if (!l) return { ok: true, size, timeLimitMs: null }
  const minutes = Number(l)
  if (!WHOLE.test(l) || minutes < 1 || minutes > MAX_LIMIT_MINUTES) {
    return { ok: false, error: `The time limit must be a whole number of minutes from 1 to ${MAX_LIMIT_MINUTES}, or empty for none.` }
  }
  return { ok: true, size, timeLimitMs: minutes * 60_000 }
}

/** Milliseconds left until `deadline` (ISO), never below 0; null without a deadline. */
export function remainingMs(deadline: string | null, nowMs: number): number | null {
  if (deadline === null) return null
  return Math.max(0, Date.parse(deadline) - nowMs)
}

/** "m:ss", or "h:mm:ss" from an hour up. Rounds up, so "0:00" only shows when time is up. */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** The countdown turns to a warning in the last minute. */
export const countdownWarning = (ms: number): boolean => ms <= 60_000

/**
 * The next unanswered position after `from`, wrapping round, and `from` itself last; null when every
 * question is answered. `from` = -1 starts at the first question.
 */
export function nextUnanswered(answered: readonly boolean[], from: number): number | null {
  const n = answered.length
  for (let k = 1; k <= n; k++) {
    const p = (((from + k) % n) + n) % n
    if (!answered[p]) return p
  }
  return null
}

/** Where a running exam opens: its first unanswered question (null when all are answered). */
export const resumePosition = (exam: Pick<ExamDetail, 'questions'>): number | null =>
  nextUnanswered(
    exam.questions.map((q) => q.answered),
    -1
  )

export type ReplyAction =
  /** Show this question next. */
  | { kind: 'next'; position: number }
  /** Every question is answered: show the review step. */
  | { kind: 'review' }
  /** Time ran out: submit the exam (no review step). */
  | { kind: 'time_up'; exam: ExamDetail }

/** What the run screen does with an `exam:answer` reply for the question at `position`. */
export function replyAction(reply: ExamAnswerReply, answered: readonly boolean[], position: number): ReplyAction {
  if (reply.kind === 'time_up') return { kind: 'time_up', exam: reply.exam }
  if (reply.answered >= reply.size) return { kind: 'review' }
  const now = answered.map((a, p) => a || p === position)
  const next = nextUnanswered(now, position)
  return next === null ? { kind: 'review' } : { kind: 'next', position: next }
}

/** Whether Enter in the running exam saves the answer: never while an answer is being saved or the exam is finishing. */
export const enterSubmits = (s: { busy: boolean; finishing: boolean }): boolean => !s.busy && !s.finishing

/** `text` on one line (whitespace collapsed), cut to `max` characters with "…". */
export function snippet(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The Submit-exam confirmation, or null when nothing is unanswered or flagged (then it submits straight away). */
export function submitConfirmText(unanswered: number, flagged: number): string | null {
  if (unanswered === 0 && flagged === 0) return null
  const parts = ['Submit the exam?']
  if (unanswered > 0) parts.push(`${plural(unanswered, 'unanswered question', 'unanswered questions')} will count as wrong.`)
  if (flagged > 0) parts.push(`${plural(flagged, 'question is', 'questions are')} flagged to come back to.`)
  return parts.join(' ')
}

/** The highlighted row after a list key (↑ ↓ Home End), clamped to the list; null for other keys. */
export function listMove(count: number, current: number, key: string): number | null {
  if (count <= 0) return null
  if (key === 'ArrowDown') return Math.min(count - 1, current + 1)
  if (key === 'ArrowUp') return Math.max(0, current - 1)
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/**
 * Whether the countdown finishes the exam now: at zero, unless a finish is already running or the
 * last one failed (then the learner retries, so a lasting failure doesn't loop).
 */
export const autoFinish = (s: { remaining: number | null; finishing: boolean; finishFailed: boolean }): boolean =>
  s.remaining === 0 && !s.finishing && !s.finishFailed

/** "All decks" for an empty selection, otherwise the deck paths, each shortened to its last 3 levels when deeper. */
export const deckLabel = (decks: readonly { name: string }[]): string => (decks.length ? decks.map((d) => shortPath(d.name)).join(', ') : 'All decks')

/** The full deck paths, for a tooltip on `deckLabel`. */
export const deckTitle = (decks: readonly { name: string }[]): string => (decks.length ? decks.map((d) => d.name).join(', ') : 'All decks')
