import type { Card } from '@shared/types'

export type LibraryFilters = { deckIds: string[]; q: string; attentionOnly: boolean }
export const EMPTY_FILTERS: LibraryFilters = { deckIds: [], q: '', attentionOnly: false }

export const flagged = (c: Card) => c.status === 'needs_attention' || c.status === 'failed'

/** Applies the Library filters: any selected deck (none = all), every search term in question or answer, attention only. */
export function filterCards(cards: Card[], f: LibraryFilters): Card[] {
  const terms = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  return cards.filter((c) => {
    if (f.deckIds.length && !f.deckIds.includes(c.deck_id)) return false
    if (f.attentionOnly && !flagged(c)) return false
    if (terms.length) {
      const text = `${c.question}\n${c.answer}`.toLowerCase()
      if (!terms.every((t) => text.includes(t))) return false
    }
    return true
  })
}
