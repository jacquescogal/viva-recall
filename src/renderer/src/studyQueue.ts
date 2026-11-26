import { shuffleOptions } from '@shared/mcq'
import type { StudyItem } from '@shared/types'

/** A study-session queue entry. `retry` counts how many times the card has been put back this session. */
export type QueueItem = StudyItem & { retry?: number }

/** How many other cards are shown before a missed card comes back. */
export const RETRY_GAP = 3

/**
 * The queue with the card at `index` put back `gap` cards later, or at the end if fewer remain.
 * The copy counts one more retry, and a multiple-choice card gets a fresh order of the same options,
 * as every presentation in a session does. The input is not changed.
 */
export function requeue(queue: QueueItem[], index: number, gap = RETRY_GAP, random: () => number = Math.random): QueueItem[] {
  const item = queue[index]
  if (!item) return queue
  const at = Math.min(index + 1 + gap, queue.length)
  const copy: QueueItem = { ...item, retry: (item.retry ?? 0) + 1 }
  if (item.choices) copy.choices = shuffleOptions(item.choices, random)
  return [...queue.slice(0, at), copy, ...queue.slice(at)]
}
