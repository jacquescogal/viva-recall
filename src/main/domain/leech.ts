import { crossedIntoLeech, type LeechSettings } from '@shared/leech'
import type { LeechOutcome, ReviewLogRow } from '@shared/types'
import type { Repo } from '../db/repo'
import type { LapsesChanged } from './scheduler'

/**
 * `T`, unless it is a promise (or other thenable), when it is `never`. A pin is released when its callback returns,
 * so the work after an `await` would run unpinned: callbacks returning a promise are refused at compile time.
 */
export type SyncOnly<T> = T extends PromiseLike<unknown> ? never : T

/**
 * Holds one settings read while `fn` runs. The pin lasts only for synchronous work: it is released as soon as `fn`
 * returns, so an async `fn` would read fresh settings after its first `await`. Its type therefore rejects callbacks
 * that return a promise; do the async part first and pin only the synchronous rating that follows.
 */
export type Pin = <T>(fn: () => SyncOnly<T>) => T

/**
 * Where the leech settings come from. A plain reader is read at every use; a pinned reader (`pinnedLeech`) can hold
 * one read for a whole rating, so the hook that suspends and the outcome that reports it use the same settings.
 */
export type LeechSource = (() => LeechSettings) & { pin?: Pin }

/**
 * Wraps `read` so that during `pin(fn)` every read returns the one snapshot taken when `fn` started. `fn` must be
 * synchronous (see `Pin`): the snapshot is dropped when it returns.
 */
export function pinnedLeech(read: () => LeechSettings): LeechSource & { pin: Pin } {
  let pinned: LeechSettings | null = null
  const get = () => pinned ?? read()
  const pin = <T>(fn: () => SyncOnly<T>): T => {
    if (pinned) return fn()
    pinned = read()
    try {
      return fn()
    } finally {
      pinned = null
    }
  }
  return Object.assign(get, { pin })
}

/** Runs `fn` with `source`'s settings held for its duration, when the source can pin them. `fn` must be synchronous. */
export const withPinned = <T>(source: LeechSource, fn: () => SyncOnly<T>): T => (source.pin ? source.pin<T>(fn) : fn())

/**
 * The leech policy, as the scheduler's `onLapsesChanged` hook (so it runs in the rating's transaction). A change that
 * takes a ready, unsuspended card to the threshold suspends it as a leech when auto-suspend is on. A change that lowers
 * the lapses below the threshold (an undo, an appeal correction, a schedule reset) lifts a leech suspension. A
 * learner's suspension is never changed. Settings are read at each change, so a new threshold applies from then on.
 * `onChange` hears every card whose suspension this changes (to announce it to the renderer).
 */
export function leechHook(repo: Repo, settings: () => LeechSettings, onChange?: (cardId: string) => void): LapsesChanged {
  return (cardId, before, after) => {
    const { threshold, autoSuspend } = settings()
    const card = repo.getCard(cardId)
    if (!card) return
    if (crossedIntoLeech(before, after, threshold)) {
      if (autoSuspend && card.status === 'ready' && card.suspended === null) {
        repo.setSuspended([cardId], 'leech')
        onChange?.(cardId)
      }
    } else if (after < before && after < threshold && card.suspended === 'leech') {
      repo.setSuspended([cardId], null)
      onChange?.(cardId)
    }
  }
}

/** What a new rating (its review log entry) did to the card's leech status, for the rating's result. */
export function leechOutcome(repo: Repo, log: ReviewLogRow, threshold: number): LeechOutcome {
  const lapses = (s: unknown) => ((s as { lapses?: number } | null)?.lapses ?? 0)
  return lapsesOutcome(repo, log.card_id, lapses(log.state_before), lapses(log.state_after), threshold)
}

/** What a change of a card's lapses from `before` to `after` did to its leech status (e.g. an appeal correction). */
export function lapsesOutcome(repo: Repo, cardId: string, before: number, after: number, threshold: number): LeechOutcome {
  if (!crossedIntoLeech(before, after, threshold)) return {}
  return repo.getCard(cardId)?.suspended === 'leech' ? { becameLeech: true, leechSuspended: true } : { becameLeech: true }
}
