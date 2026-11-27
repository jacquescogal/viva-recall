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

/**
 * The queue without the retry copy that `requeue(queue, index)` put back: the first later entry for the same card
 * with one more retry. Unchanged when there is none. The input is not changed.
 */
export function unrequeue(queue: QueueItem[], index: number): QueueItem[] {
  const item = queue[index]
  if (!item) return queue
  const want = (item.retry ?? 0) + 1
  const at = queue.findIndex((q, k) => k > index && q.card.id === item.card.id && (q.retry ?? 0) === want)
  return at < 0 ? queue : [...queue.slice(0, at), ...queue.slice(at + 1)]
}

/**
 * The queue without any entry for `cardId` (a card taken out of the session), and `shift`, which maps an index
 * in the old queue to the new one: the old index less the removed entries before it. For a removed entry that is
 * the index of the next one kept. The input is not changed.
 */
export function withoutCard(queue: QueueItem[], cardId: string): { queue: QueueItem[]; shift: (index: number) => number } {
  const removed: number[] = []
  queue.forEach((q, k) => {
    if (q.card.id === cardId) removed.push(k)
  })
  if (removed.length === 0) return { queue, shift: (k) => k }
  return {
    queue: queue.filter((q) => q.card.id !== cardId),
    shift: (k) => k - removed.filter((r) => r < k).length
  }
}
