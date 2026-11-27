import type { CardStatus } from './types'

/** Leech detection settings: a card is a leech at `threshold` lapses; `autoSuspend` suspends it when it gets there. */
export interface LeechSettings {
  /** Lapses (Again ratings in the Review state) that make a ready card a leech, 2–99. */
  threshold: number
  /** Suspend a card (reason 'leech') when a rating or correction takes it to the threshold. */
  autoSuspend: boolean
}

export const LEECH_THRESHOLD_MIN = 2
export const LEECH_THRESHOLD_MAX = 99
export const DEFAULT_LEECH: Readonly<LeechSettings> = Object.freeze({ threshold: 8, autoSuspend: false })

/** Leech status is derived, never stored: a ready card whose live lapses are at or above the threshold. */
export function isLeech(card: { status: CardStatus; lapses: number }, threshold: number): boolean {
  return card.status === 'ready' && card.lapses >= threshold
}

/** A change of lapses from `before` to `after` that takes a card from below the threshold to at or above it. */
export function crossedIntoLeech(before: number, after: number, threshold: number): boolean {
  return before < threshold && after >= threshold
}
