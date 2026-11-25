import { deckPaths, descendantIds, shortPath } from '@shared/deckTree'
import type { Deck } from '@shared/types'
import { expandTo } from './deckNav'
import { isArchived } from './deckStates'

/** What the content pane header needs to know to manage one deck. */
export interface DeckFacts {
  /** Full " / " path. */
  path: string
  /** The parent's full path, or null for a top-level deck. */
  parentPath: string | null
  /** Rolled-up card and due counts (subdecks included, archived ones too). */
  cards: number
  due: number
  /** Number of direct subdecks, archived ones included. */
  subdecks: number
  /** How many of those direct subdecks are effectively archived. */
  archivedSubdecks: number
  /** Cards in the deck itself, not in its subdecks. */
  ownCards: number
  /** The deck and its subdecks: it can't move there, nor send its cards there when deleted. */
  notTargets: string[]
  /** Decks a picker could offer as targets for its cards: outside its subtree and not archived (pickers hide those). */
  otherDecks: number
}

/**
 * Facts about `deckId` for the pane header. `decks` must include archived decks and `stats` must be the rolled-up
 * per-deck counts, so the delete dialog counts archived subdecks. Null when the deck is unknown.
 */
export function deckFacts(decks: Deck[], stats: Record<string, { cards: number; due: number } | undefined>, deckId: string): DeckFacts | null {
  const deck = decks.find((d) => d.id === deckId)
  if (!deck) return null
  const paths = deckPaths(decks)
  const children = decks.filter((d) => d.parent_id === deckId && d.id !== deckId)
  const cards = stats[deckId]?.cards ?? 0
  // Counts are rolled up, so a deck's own cards are its total minus its direct subdecks' totals.
  const ownCards = cards - children.reduce((n, c) => n + (stats[c.id]?.cards ?? 0), 0)
  const subtree = descendantIds(decks, deckId)
  return {
    path: paths.get(deckId) ?? deck.name,
    parentPath: deck.parent_id ? (paths.get(deck.parent_id) ?? null) : null,
    cards,
    due: stats[deckId]?.due ?? 0,
    subdecks: children.length,
    archivedSubdecks: children.filter(isArchived).length,
    ownCards,
    notTargets: [...subtree],
    otherDecks: decks.filter((d) => !subtree.has(d.id) && !isArchived(d)).length
  }
}

/**
 * The pane header's title: "All decks", or the current deck's path shortened as elsewhere (the full path is the tooltip).
 * A later breadcrumb can replace it.
 */
export function paneTitle(facts: DeckFacts | null): { text: string; title?: string } {
  return facts ? { text: shortPath(facts.path), title: facts.path } : { text: 'All decks' }
}

/** The Library's current deck and the panel's expanded decks. */
export interface PaneSelection {
  deckId: string | null
  expanded: string[]
}

/** `decks` with `deck` added, or replacing the deck with the same id. */
function withDeck(decks: Deck[], deck: Deck): Deck[] {
  return decks.some((d) => d.id === deck.id) ? decks.map((d) => (d.id === deck.id ? deck : d)) : [...decks, deck]
}

/** After creating a deck (top-level or subdeck): it becomes current, and its parent is expanded so it is listed. */
export function afterCreate(decks: Deck[], expanded: readonly string[], created: Deck): PaneSelection {
  return { deckId: created.id, expanded: expandTo(withDeck(decks, created), expanded, created.id) }
}

/** After moving a deck: it stays current, and its new parent (and that parent's ancestors) is expanded. */
export function afterMove(decks: Deck[], expanded: readonly string[], moved: Deck): PaneSelection {
  return { deckId: moved.id, expanded: expandTo(withDeck(decks, moved), expanded, moved.id) }
}

/**
 * After deleting `deckId`: its parent becomes current (null, All decks, for a top-level deck). The decks the delete
 * removed leave the expanded list: the deck itself, and with `delete_cards` its whole subtree.
 */
export function afterDelete(decks: Deck[], expanded: readonly string[], deckId: string, mode: 'move' | 'delete_cards'): PaneSelection {
  const parent = decks.find((d) => d.id === deckId)?.parent_id ?? null
  const removed = mode === 'delete_cards' ? descendantIds(decks, deckId) : new Set([deckId])
  return { deckId: parent, expanded: expanded.filter((id) => !removed.has(id)) }
}

/** What the import panel starts with when opened from the Library. */
export interface ImportDefaults {
  /** The deck for cards that name none: the current deck, or null (nothing preselected) for All decks. */
  fallbackDeckId: string | null
  /** Let the import's deck picker list archived decks, so an archived current deck is kept rather than dropped. */
  includeArchived: boolean
}

/** The import panel's starting choices for the Library's current deck (null for All decks). */
export function importDefaults(currentDeckId: string | null, showArchived: boolean): ImportDefaults {
  return { fallbackDeckId: currentDeckId, includeArchived: showArchived }
}
