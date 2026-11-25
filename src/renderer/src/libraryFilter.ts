import { descendantIds } from '@shared/deckTree'
import type { Card, Deck } from '@shared/types'

/** `showArchived`: also list effectively archived decks' cards and offer those decks in the deck filter. */
export type LibraryFilters = { deckIds: string[]; q: string; attentionOnly: boolean; showArchived: boolean }
export const EMPTY_FILTERS: LibraryFilters = { deckIds: [], q: '', attentionOnly: false, showArchived: false }

export const flagged = (c: Card) => c.status === 'needs_attention' || c.status === 'failed'

/**
 * The cards the Library can show at all: with `showArchived` off, cards in effectively archived decks are left
 * out (inactive decks' cards always stay). `decks` should include archived decks.
 */
export function visibleCards(cards: Card[], decks: Deck[], showArchived: boolean): Card[] {
  if (showArchived) return cards
  const archived = new Set(decks.filter((d) => d.effective_state === 'archived').map((d) => d.id))
  return archived.size ? cards.filter((c) => !archived.has(c.deck_id)) : cards
}

/** The decks the Library's deck filter offers: effectively archived ones only with `showArchived`. */
export function filterDecks(decks: Deck[], showArchived: boolean): Deck[] {
  return showArchived ? decks : decks.filter((d) => d.effective_state !== 'archived')
}

/**
 * Applies the Library filters: archived decks' cards only with `showArchived`, any selected deck or one of its
 * subdecks (none = all), every search term in question or answer, attention only. `decks` is the full deck
 * list (archived decks included), used to find subdecks and archived decks.
 */
export function filterCards(cards: Card[], f: LibraryFilters, decks: Deck[]): Card[] {
  cards = visibleCards(cards, decks, !!f.showArchived)
  const inDecks = new Set(f.deckIds.flatMap((id) => [...descendantIds(decks, id)]))
  const terms = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  return cards.filter((c) => {
    if (f.deckIds.length && !inDecks.has(c.deck_id)) return false
    if (f.attentionOnly && !flagged(c)) return false
    if (terms.length) {
      const text = `${c.question}\n${c.answer}`.toLowerCase()
      if (!terms.every((t) => text.includes(t))) return false
    }
    return true
  })
}
