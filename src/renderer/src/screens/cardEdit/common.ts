import type { Returns } from '../../api'

/** The card the edit forms work on, as `cards:get` returns it. */
export type CardData = NonNullable<Returns<'cards:get'>>

export const SCHEDULE_CHOICES = [
  { value: 'keep', label: 'Keep schedule' },
  { value: 'reset', label: 'Reset schedule' }
] as const
