/**
 * Replays a deck package card's review log through the app's FSRS scheduler (review-scheduling spec, "Replaying
 * imported review history"). Pure: the same log and parameters always give the same result (`step` seeds its fuzz
 * from the state before and the review time).
 */
import type { FsrsSettings, Grade } from '@shared/types'
import { emptyState, step, type StoredFsrs } from './scheduler'

/** One review log entry as a deck package stores it (see `PackageReview` in src/main/import/package/types.ts). */
export interface PackageRevlogEntry {
  /** Review time in milliseconds since the Unix epoch. */
  id: number
  /** Answer button: 1-4; 0 is not an answer. Under scheduler v1, learning/relearning entries use 1 again, 2 good, 3 easy. */
  ease: number
  /** 0 learning, 1 review, 2 relearning, 3 filtered; 4 manual reschedule and anything else are not answers. */
  type: number
  /** Time taken to answer, in milliseconds. */
  time: number
}

export interface ReplayedReview {
  rating: Grade
  before: StoredFsrs
  after: StoredFsrs
  /** ISO time of the review. */
  reviewedAt: string
  /** Answer time in ms, capped at REPLAY_MAX_ANSWER_MS; null when the package's time isn't a positive number. */
  answerMs: number | null
}

export interface ReplayResult {
  /** Replayed answers in time order; each entry's `before` is the previous entry's `after`. */
  entries: ReplayedReview[]
  /** The state after the last entry; null when nothing was replayed (the card starts new). */
  final: StoredFsrs | null
}

/** Longest answer time kept: 5 minutes. */
export const REPLAY_MAX_ANSWER_MS = 5 * 60_000

/** Package review types that are answers: learning, review, relearning, filtered. */
const ANSWER_TYPES = new Set([0, 1, 2, 3])
/** Latest time a JavaScript Date can hold. */
const MAX_TIME = 8.64e15

/** The app's grade for an entry, or null when it is not an answer to replay. */
export function replayGrade(entry: Pick<PackageRevlogEntry, 'ease' | 'type'>, schedulerVersion: number): Grade | null {
  const { ease, type } = entry
  if (!Number.isInteger(ease) || ease < 1 || ease > 4 || !ANSWER_TYPES.has(type)) return null
  // Scheduler v1's learning and relearning buttons were 1 again, 2 good, 3 easy.
  if (schedulerVersion < 2 && (type === 0 || type === 2) && (ease === 2 || ease === 3)) return (ease + 1) as Grade
  return ease as Grade
}

function answerMs(time: number): number | null {
  if (typeof time !== 'number' || !Number.isFinite(time) || time <= 0) return null
  return Math.min(Math.round(time), REPLAY_MAX_ANSWER_MS)
}

/**
 * Replays `revlog`: keeps answers (see `replayGrade`) with a valid time, sorts them by time (stable), and steps
 * `scheduler.step` with `params` from an empty state at the first answer.
 */
export function replayHistory(revlog: readonly PackageRevlogEntry[], params: FsrsSettings, schedulerVersion: number): ReplayResult {
  const answers: { at: number; rating: Grade; answerMs: number | null; i: number }[] = []
  revlog.forEach((e, i) => {
    const rating = replayGrade(e, schedulerVersion)
    if (rating === null || typeof e.id !== 'number' || !Number.isFinite(e.id) || e.id <= 0 || e.id > MAX_TIME) return
    answers.push({ at: Math.floor(e.id), rating, answerMs: answerMs(e.time), i })
  })
  answers.sort((a, b) => a.at - b.at || a.i - b.i)
  if (!answers.length) return { entries: [], final: null }
  let state = emptyState(new Date(answers[0].at))
  const entries: ReplayedReview[] = []
  for (const a of answers) {
    const at = new Date(a.at)
    const after = step(state, a.rating, at, params)
    entries.push({ rating: a.rating, before: state, after, reviewedAt: at.toISOString(), answerMs: a.answerMs })
    state = after
  }
  return { entries, final: state }
}
