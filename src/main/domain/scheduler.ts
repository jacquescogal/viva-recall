import { createEmptyCard, fsrs, generatorParameters, type Card as FsrsCard, type FSRS, type Grade as FsrsGrade } from 'ts-fsrs'
import { DEFAULT_FSRS_SETTINGS, type FsrsSettings, type Grade, type RatingSource, type ReviewLogRow, type Verdict } from '@shared/types'
import type { Repo } from '../db/repo'

/** The scheduling settings a fresh install uses (fuzz on). Library default weights and short-term steps always apply. */
export { DEFAULT_FSRS_SETTINGS }

const instances = new Map<string, FSRS>()

/** A shared FSRS instance for these parameters. Safe to share: each call sets its own seed and runs synchronously. */
export function fsrsFor(p: FsrsSettings): FSRS {
  const key = `${p.desiredRetention}|${p.maximumInterval}|${p.enableFuzz}`
  let f = instances.get(key)
  if (!f) {
    f = fsrs(generatorParameters({ request_retention: p.desiredRetention, maximum_interval: p.maximumInterval, enable_fuzz: p.enableFuzz }))
    instances.set(key, f)
  }
  return f
}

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

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Pure FSRS step with the given parameters. Fuzz is seeded from the state before and the review time, so the same
 * inputs always give the same result. The maximum interval is a hard cap: the library keeps Hard < Good < Easy by a
 * day each, which can pass it, so a longer interval is cut back to the cap.
 * Without `params`, DEFAULT_FSRS_SETTINGS apply, which means fuzz ON (unlike the library's own default).
 */
export function step(state: StoredFsrs, grade: Grade, at: Date, params: FsrsSettings = DEFAULT_FSRS_SETTINGS): StoredFsrs {
  const card = fsrsFor(params).next(fromStored(state), at, grade as FsrsGrade).card
  if (card.scheduled_days > params.maximumInterval) {
    card.scheduled_days = params.maximumInterval
    card.due = new Date(at.getTime() + params.maximumInterval * DAY_MS)
  }
  return toStored(card)
}

/**
 * The desired retention that applies given the nearest deck override (the deck's own or an ancestor's, see
 * `Repo.deckRetention`): that override, else the global setting. The one place this fallback lives.
 */
export function effectiveRetention(override: number | null | undefined, global: FsrsSettings): number {
  return override ?? global.desiredRetention
}

/**
 * A card's parameters: retention from its deck's override, else the nearest ancestor's, else the global setting;
 * maximum interval and fuzz are always global.
 */
export function cardParams(repo: Repo, global: () => FsrsSettings): (cardId: string) => FsrsSettings {
  return (cardId) => {
    const g = global()
    return { ...g, desiredRetention: effectiveRetention(repo.deckRetentionForCard(cardId), g) }
  }
}

/** Verdict → rating for auto-marked cards. Unsure has no rating until resolved. */
export function ratingForVerdict(v: Verdict): Grade | null {
  if (v === 'correct') return 3
  if (v === 'wrong') return 1
  return null
}

/** Called inside the write's transaction when a rating, replay, undo or reset changes a card's lapses. */
export type LapsesChanged = (cardId: string, before: number, after: number) => void

const lapses = (s: StoredFsrs | undefined): number => s?.lapses ?? 0

export class Scheduler {
  /**
   * `paramsFor` gives the parameters a card is scheduled with now; it is asked at every rating and replay.
   * `onLapsesChanged` (optional) hears every change to a card's lapses; leech detection uses it.
   */
  constructor(
    private repo: Repo,
    private paramsFor: (cardId: string) => FsrsSettings = () => DEFAULT_FSRS_SETTINGS,
    private onLapsesChanged?: LapsesChanged
  ) {}

  /** Tell `onLapsesChanged` about a change, if the lapses did change. */
  private lapsesChanged(cardId: string, before: number, after: number): void {
    if (before !== after) this.onLapsesChanged?.(cardId, before, after)
  }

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
      const was = lapses(this.repo.getFsrsState(cardId)?.state as StoredFsrs | undefined)
      const s = emptyState(at)
      this.repo.setFsrsState(cardId, s, s.due)
      this.lapsesChanged(cardId, was, lapses(s))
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
      const after = step(before, grade, at, this.paramsFor(cardId))
      this.repo.setFsrsState(cardId, after, after.due)
      this.lapsesChanged(cardId, lapses(before), lapses(after))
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
   * then rebuild the card's state by replaying every live entry in order. Imported entries are refused.
   */
  override(logId: string, grade: Grade, source: RatingSource = 'appeal_override'): ReviewLogRow {
    return this.repo.tx(() => {
      const original = this.repo.getReviewLog(logId)
      if (!original) throw new Error(`review log ${logId} not found`)
      if (original.superseded_by) throw new Error(`review log ${logId} is already superseded`)
      if (original.undone_at) throw new Error(`review log ${logId} was undone`)
      // Imported history has no mark or answer of the app's to rate again.
      if (original.source === 'imported') throw new Error('Imported review history can’t be changed')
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
   * Refuses, changing nothing, an entry that is missing, replaced, retired by a reset, already undone, imported from a
   * deck package or not latest.
   */
  undo(logId: string, at = new Date()): { due_at: string } {
    return this.repo.tx(() => {
      const entry = this.repo.getReviewLog(logId)
      if (!entry) throw new Error('This rating no longer exists, so it can’t be undone')
      if (entry.undone_at) throw new Error('This rating has already been undone')
      if (entry.source === 'imported') throw new Error('Imported review history can’t be undone')
      if (entry.superseded_by === entry.id) throw new Error('This rating can’t be undone: the card’s schedule was reset since')
      if (entry.superseded_by) throw new Error('This rating can’t be undone: it was replaced by another rating')
      const live = this.repo.listReviewLog(entry.card_id)
      if (live[live.length - 1]?.id !== entry.id) throw new Error('Only the card’s latest rating can be undone')
      this.repo.markReviewLogUndone(entry.id, at.toISOString())
      const was = lapses(this.repo.getFsrsState(entry.card_id)?.state as StoredFsrs | undefined)
      const before = entry.state_before as StoredFsrs
      this.repo.setFsrsState(entry.card_id, before, before.due)
      this.lapsesChanged(entry.card_id, was, lapses(before))
      return { due_at: before.due }
    })
  }

  /** Recompute states of all live entries from the first live entry's starting state, with the card's current parameters. */
  replay(cardId: string): void {
    const live = this.repo.listReviewLog(cardId)
    if (!live.length) return
    const params = this.paramsFor(cardId)
    const was = lapses(this.repo.getFsrsState(cardId)?.state as StoredFsrs | undefined)
    let state = live[0].state_before as StoredFsrs
    for (const e of live) {
      const after = step(state, e.rating, new Date(e.reviewed_at), params)
      this.repo.updateLogStates(e.id, state, after)
      state = after
    }
    this.repo.setFsrsState(cardId, state, state.due)
    this.lapsesChanged(cardId, was, lapses(state))
  }
}
