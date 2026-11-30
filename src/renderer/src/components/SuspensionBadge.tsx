import type { Card } from '@shared/types'
import { isBuried } from '../libraryFilter'

const localDate = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** "tomorrow" when the burial ends on the next local day, else its local date. */
export function buriedUntilLabel(until: string, now: number = Date.now()): string {
  const end = new Date(until)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  return localDate(end) === localDate(tomorrow) ? 'tomorrow' : end.toLocaleDateString()
}
/** The suspension badge's text (the same on a card page and a Library row), or null when the card is not suspended. */
/** The suspension badge's text, or null when the card is not suspended. */
export function suspendedLabel(c: Pick<Card, 'suspended'>): string | null {
  if (!c.suspended) return null
  return c.suspended === 'leech' ? 'Suspended (leech)' : 'Suspended'
}

/**
 * A card's suspension and burial badges: on its page "Suspended" / "Suspended (leech)" and "Buried until tomorrow"
 * (or a date); on a Library row the same suspension badge and the short "Buried". An ended burial shows none.
 */
export function SuspensionBadge({ card, variant, now }: { card: Pick<Card, 'suspended' | 'buried_until'>; variant: 'page' | 'row'; now?: number }) {
  const suspended = suspendedLabel(card)
  const buried = isBuried(card, now)
  return (
    <>
      {suspended && <span className="badge suspension suspended">{suspended}</span>}
      {buried && card.buried_until && (
        <span className="badge suspension buried">{variant === 'row' ? 'Buried' : `Buried until ${buriedUntilLabel(card.buried_until, now)}`}</span>
      )}
    </>
  )
}
