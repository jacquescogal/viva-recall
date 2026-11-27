import { descendantIds } from '@shared/deckTree'
import { DEFAULT_LEECH, isLeech } from '@shared/leech'
import { sameTag } from '@shared/tags'
import type { Card, Deck } from '@shared/types'

/**
 * `deckId`: the Library's current deck, chosen in the deck navigation panel (null = All decks).
 * `showArchived`: also list effectively archived decks' cards and those decks in the panel.
 * `suspendedOnly`: list only suspended cards (for any reason).
 * `leechOnly`: list only leech cards (see `isLeech`).
 * `tag`: list only cards carrying this tag, compared case-insensitively (null = any tag).
 */
export type LibraryFilters = {
  deckId: string | null
  q: string
  attentionOnly: boolean
  showArchived: boolean
  suspendedOnly: boolean
  leechOnly: boolean
  tag: string | null
}
export const EMPTY_FILTERS: LibraryFilters = { deckId: null, q: '', attentionOnly: false, showArchived: false, suspendedOnly: false, leechOnly: false, tag: null }

/** Needs the learner: needs attention or failed, and not being fixed by the repair assistant. */
export const flagged = (c: Card) => !c.fixing && (c.status === 'needs_attention' || c.status === 'failed')

/** Suspended, by the learner or as a leech. */
export const isSuspended = (c: Pick<Card, 'suspended'>) => !!c.suspended

/** Buried now: its burial ends after `now`. An ended burial is never cleared, so it is compared, not just present. */
export const isBuried = (c: Pick<Card, 'buried_until'>, now: number = Date.now()) => !!c.buried_until && Date.parse(c.buried_until) > now

/**
 * The cards the Library can show at all: with `showArchived` off, cards in effectively archived decks are left
 * out (inactive decks' cards always stay). `decks` should include archived decks.
 */
export function visibleCards(cards: Card[], decks: Deck[], showArchived: boolean): Card[] {
  if (showArchived) return cards
  const archived = new Set(decks.filter((d) => d.effective_state === 'archived').map((d) => d.id))
  return archived.size ? cards.filter((c) => !archived.has(c.deck_id)) : cards
}

/**
 * Applies the Library filters: archived decks' cards only with `showArchived`, the current deck and its
 * subdecks (null = all), every search term in question or answer, attention only, suspended only, leeches only (by
 * `leechThreshold`), the tag. `decks` is the full deck list (archived decks included), used to find subdecks and archived decks.
 */
export function filterCards(cards: Card[], f: LibraryFilters, decks: Deck[], leechThreshold: number = DEFAULT_LEECH.threshold): Card[] {
  cards = visibleCards(cards, decks, !!f.showArchived)
  const inDeck = f.deckId ? descendantIds(decks, f.deckId) : null
  const terms = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  return cards.filter((c) => {
    if (inDeck && !inDeck.has(c.deck_id)) return false
    if (f.attentionOnly && !flagged(c)) return false
    if (f.suspendedOnly && !isSuspended(c)) return false
    if (f.leechOnly && !isLeech(c, leechThreshold)) return false
    if (f.tag && !(c.tags ?? []).some((t) => sameTag(t, f.tag!))) return false
    if (terms.length) {
      const text = `${c.question}\n${c.answer}`.toLowerCase()
      if (!terms.every((t) => text.includes(t))) return false
    }
    return true
  })
}
