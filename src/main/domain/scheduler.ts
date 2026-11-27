import { createEmptyCard, fsrs, type Card as FsrsCard, type Grade as FsrsGrade } from 'ts-fsrs'
import type { Grade, RatingSource, ReviewLogRow, Verdict } from '@shared/types'
import type { Repo } from '../db/repo'

const f = fsrs()

/** JSON form of an FSRS card: dates as ISO strings. */
export type StoredFsrs = Omit<FsrsCard, 'due' | 'last_review'> & { due: string; last_review?: string }

export function toStored(c: FsrsCard): StoredFsrs {
  return {
    ...c,
    due: new Date(c.due).toISOString(),
    last_review: c.last_review ? new Date(c.last_review).toISOString() : undefined
  }
}

export function fromStored(s: StoredFsrs): FsrsCard {
  return { ...s, due: new Date(s.due), last_review: s.last_review ? new Date(s.last_review) : undefined }
}

export function emptyState(at: Date): StoredFsrs {
  return toStored(createEmptyCard(at))
}

/** Pure FSRS step. */
export function step(state: StoredFsrs, grade: Grade, at: Date): StoredFsrs {
  return toStored(f.next(fromStored(state), at, grade as FsrsGrade).card)
}

/** Verdict → rating for auto-marked cards. Unsure has no rating until resolved. */
export function ratingForVerdict(v: Verdict): Grade | null {
  if (v === 'correct') return 3
  if (v === 'wrong') return 1
  return null
}

export class Scheduler {
  constructor(private repo: Repo) {}

  /** Called when a card first becomes ready. No-op if it already has a schedule. */
  ensureScheduled(cardId: string, at = new Date()): void {
    if (this.repo.getFsrsState(cardId)) return
    const s = emptyState(at)
    this.repo.setFsrsState(cardId, s, s.due)
  }

  resetSchedule(cardId: string, at = new Date()): void {
    this.repo.tx(() => {
      // Retire the old history so replays start from the new empty state; entries are kept, never deleted.
      for (const e of this.repo.listReviewLog(cardId)) this.repo.supersede(e.id, e.id)
      const s = emptyState(at)
      this.repo.setFsrsState(cardId, s, s.due)
    })
  }

  apply(
    cardId: string,
    grade: Grade,
    source: RatingSource,
    markId: string | null,
    at = new Date(),
    answerMs: number | null = null
  ): ReviewLogRow {
    return this.repo.tx(() => {
      const current = this.repo.getFsrsState(cardId)
      const before = (current?.state as StoredFsrs) ?? emptyState(at)
      const after = step(before, grade, at)
      this.repo.setFsrsState(cardId, after, after.due)
      return this.repo.appendReviewLog({
        card_id: cardId,
        mark_id: markId,
        rating: grade,
        source,
        state_before: before,
        state_after: after,
        reviewed_at: at.toISOString(),
        answer_ms: answerMs
      })
    })
  }

  /**
   * Overturn a past review: supersede it with a corrected rating at the original time,
   * then rebuild the card's state by replaying every live entry in order.
   */
  override(logId: string, grade: Grade, source: RatingSource = 'appeal_override'): ReviewLogRow {
    return this.repo.tx(() => {
      const original = this.repo.getReviewLog(logId)
      if (!original) throw new Error(`review log ${logId} not found`)
      if (original.superseded_by) throw new Error(`review log ${logId} is already superseded`)
      if (original.undone_at) throw new Error(`review log ${logId} was undone`)
      const replacement = this.repo.appendReviewLog({
        card_id: original.card_id,
        mark_id: original.mark_id,
        rating: grade,
        source,
        state_before: original.state_before,
        state_after: original.state_after,
        reviewed_at: original.reviewed_at,
        // The replacement rates the same answer, so it keeps that answer's duration.
        answer_ms: original.answer_ms
      })
      this.repo.supersede(original.id, replacement.id)
      this.replay(original.card_id)
      return this.repo.getReviewLog(replacement.id)!
    })
  }

  /**
   * Undo the card's latest live rating: mark the entry undone (it is kept) and put the card's FSRS state and due
   * date back to the entry's state before. Only the latest live entry qualifies, so its state before is the state
   * after the previous live entry, or the start state when it was the only one (which `replay` can't rebuild).
   * Refuses, changing nothing, an entry that is missing, replaced, retired by a reset, already undone or not latest.
   */
  undo(logId: string, at = new Date()): { due_at: string } {
    return this.repo.tx(() => {
      const entry = this.repo.getReviewLog(logId)
      if (!entry) throw new Error('This rating no longer exists, so it can’t be undone')
      if (entry.undone_at) throw new Error('This rating has already been undone')
      if (entry.superseded_by === entry.id) throw new Error('This rating can’t be undone: the card’s schedule was reset since')
      if (entry.superseded_by) throw new Error('This rating can’t be undone: it was replaced by another rating')
      const live = this.repo.listReviewLog(entry.card_id)
      if (live[live.length - 1]?.id !== entry.id) throw new Error('Only the card’s latest rating can be undone')
      this.repo.markReviewLogUndone(entry.id, at.toISOString())
      const before = entry.state_before as StoredFsrs
      this.repo.setFsrsState(entry.card_id, before, before.due)
      return { due_at: before.due }
    })
  }

  /** Recompute states of all live entries from the first live entry's starting state. */
  replay(cardId: string): void {
    const live = this.repo.listReviewLog(cardId)
    if (!live.length) return
    let state = live[0].state_before as StoredFsrs
    for (const e of live) {
      const after = step(state, e.rating, new Date(e.reviewed_at))
      this.repo.updateLogStates(e.id, state, after)
      state = after
    }
    this.repo.setFsrsState(cardId, state, state.due)
  }
}
