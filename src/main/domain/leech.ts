import { crossedIntoLeech, type LeechSettings } from '@shared/leech'
import type { LeechOutcome, ReviewLogRow } from '@shared/types'
import type { Repo } from '../db/repo'
import type { LapsesChanged } from './scheduler'

/**
 * The leech policy, as the scheduler's `onLapsesChanged` hook (so it runs in the rating's transaction). A change that
 * takes a ready, unsuspended card to the threshold suspends it as a leech when auto-suspend is on. A change that lowers
 * the lapses below the threshold (an undo, an appeal correction, a schedule reset) lifts a leech suspension. A
 * learner's suspension is never changed. Settings are read at each change, so a new threshold applies from then on.
 */
export function leechHook(repo: Repo, settings: () => LeechSettings): LapsesChanged {
  return (cardId, before, after) => {
    const { threshold, autoSuspend } = settings()
    const card = repo.getCard(cardId)
    if (!card) return
    if (crossedIntoLeech(before, after, threshold)) {
      if (autoSuspend && card.status === 'ready' && card.suspended === null) repo.setSuspended([cardId], 'leech')
    } else if (after < before && after < threshold && card.suspended === 'leech') {
      repo.setSuspended([cardId], null)
    }
  }
}

/** What a new rating (its review log entry) did to the card's leech status, for the rating's result. */
export function leechOutcome(repo: Repo, log: ReviewLogRow, threshold: number): LeechOutcome {
  const lapses = (s: unknown) => ((s as { lapses?: number } | null)?.lapses ?? 0)
  if (!crossedIntoLeech(lapses(log.state_before), lapses(log.state_after), threshold)) return {}
  return repo.getCard(log.card_id)?.suspended === 'leech' ? { becameLeech: true, leechSuspended: true } : { becameLeech: true }
}
