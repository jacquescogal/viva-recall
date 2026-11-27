import { deckPaths, deckTree, descendantIds, PATH_SEP } from '@shared/deckTree'
import type { Card, DailyLimits, Deck } from '@shared/types'
import { ancestorIds, expandTo } from './deckNav'
import { isArchived } from './deckStates'
import type { LibraryFilters } from './libraryFilter'

/** What the content pane header needs to know to manage one deck. */
export interface DeckFacts {
  /** Full " / " path. */
  path: string
  /** The parent's full path, or null for a top-level deck. */
  parentPath: string | null
  /** Rolled-up card count (subdecks included, archived ones too). */
  cards: number
  /** Rolled-up due count: only subdecks sharing the deck's effective state, so never archived ones (see decks:stats). */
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

/** One deck in the pane header's breadcrumb. */
export interface Crumb {
  id: string
  name: string
  /** The current deck itself (shown as text, not a link). */
  current: boolean
}

/** The pane header's breadcrumb for the current deck. */
export interface Breadcrumb {
  /** The last `levels` decks of the path, top-most first, ending with the current deck. */
  crumbs: Crumb[]
  /** Whether higher ancestors were left out (shown as a leading "…"). */
  truncated: boolean
  /** Full " / " path, for the tooltip. */
  path: string
}

/**
 * The breadcrumb for `deckId`: its ancestors and itself, cut to the last `levels` levels like `shortPath`
 * ("A / B / C / D" → "… / B / C / D"). Null for All decks or an unknown deck (the title then reads "All decks").
 */
export function breadcrumb(decks: Deck[], deckId: string | null, levels = 3): Breadcrumb | null {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const deck = deckId ? byId.get(deckId) : undefined
  if (!deck) return null
  const chain = [...ancestorIds(decks, deck.id).reverse(), deck.id]
  const crumbs = chain.slice(-levels).map((id) => ({ id, name: byId.get(id)!.name, current: id === deck.id }))
  return { crumbs, truncated: chain.length > levels, path: deckPaths(decks).get(deck.id) ?? deck.name }
}

/** The breadcrumb as plain text, e.g. "… / B / C / D". */
export function breadcrumbText(b: Breadcrumb): string {
  return [...(b.truncated ? ['…'] : []), ...b.crumbs.map((c) => c.name)].join(PATH_SEP)
}

/** The current deck's cards split for the pane: "In this deck" (`own`) and "In subdecks" (`sub`). */
export interface PaneSections {
  own: Card[]
  sub: Card[]
  /** How many cards each section has before the search and attention filter, for "N of M". */
  ownTotal: number
  subTotal: number
}

/**
 * Splits the shown cards (all filters applied) into the deck's own cards and its subdecks' cards. `inDeck` is the same
 * deck's cards without the search and attention filter, for the totals. For All decks (null) every card is in `sub`,
 * which the pane titles "Cards".
 */
export function paneSections(shown: readonly Card[], inDeck: readonly Card[], deckId: string | null): PaneSections {
  const isOwn = (c: Card) => deckId !== null && c.deck_id === deckId
  const ownTotal = inDeck.filter(isOwn).length
  return { own: shown.filter(isOwn), sub: shown.filter((c) => !isOwn(c)), ownTotal, subTotal: inDeck.length - ownTotal }
}

/** One entry of the pane's Subdecks (or, for All decks, Decks) list. */
export interface SubdeckRow {
  deck: Deck
  /** Full " / " path, for the tooltip. */
  path: string
  /** Cards the pane would list for it (as the navigation panel counts them). */
  cards: number
  /**
   * Rolled-up due count from decks:stats. It never includes due cards in effectively archived decks (they differ
   * from any listed deck's state, and an archived row has none), so it agrees with `cards` while Show archived is off.
   */
  due: number
}

/**
 * The direct subdecks of `parentId` (the top-level decks for null, All decks), siblings by name ignoring case;
 * effectively archived decks only with `showArchived`. `counts` are the panel's per-deck counts (subtreeCounts of the
 * visible cards), `stats` the rolled-up per-deck counts (decks:stats) for the due count. The pane can't derive due
 * counts from the cards (they carry no schedule), so it relies on decks:stats leaving archived descendants out.
 */
export function subdeckRows(
  decks: Deck[],
  parentId: string | null,
  showArchived: boolean,
  counts: ReadonlyMap<string, number>,
  stats: Record<string, { cards: number; due: number } | undefined>
): SubdeckRow[] {
  const listed = showArchived ? decks : decks.filter((d) => !isArchived(d))
  const paths = deckPaths(decks)
  return deckTree(listed)
    .filter((r) => (parentId === null ? r.depth === 0 : r.deck.parent_id === parentId && r.deck.id !== parentId))
    .map((r) => ({ deck: r.deck, path: paths.get(r.deck.id) ?? r.path, cards: counts.get(r.deck.id) ?? 0, due: stats[r.deck.id]?.due ?? 0 }))
}

/**
 * The Deck column labels for the pane's card table: each subdeck's path relative to the current deck ("B / X" under
 * "A" for "A / B / X"); for All decks (null) every deck's full path. The column shortens them; the tooltip uses full paths.
 */
export function relativeDeckNames(decks: Deck[], deckId: string | null): Map<string, string> {
  const paths = deckPaths(decks)
  if (!deckId) return paths
  const base = paths.get(deckId)
  const out = new Map<string, string>()
  for (const id of descendantIds(decks, deckId)) {
    if (id === deckId) continue
    const p = paths.get(id)
    if (p === undefined) continue
    out.set(id, base && p.startsWith(base + PATH_SEP) ? p.slice(base.length + PATH_SEP.length) : p)
  }
  return out
}

/** A section's count for its title: "N", or "N of M" while a search, the attention, suspended or leech filter applies. */
export function sectionCount(shown: number, total: number, filtering: boolean): string {
  return filtering ? `${shown} of ${total}` : `${total}`
}

/** Whether a search, the attention, suspended, leech or tag filter is narrowing the card sections. */
export function searching(f: Pick<LibraryFilters, 'q' | 'attentionOnly' | 'suspendedOnly' | 'leechOnly'> & { tag?: string | null }): boolean {
  return !!f.q.trim() || f.attentionOnly || f.suspendedOnly || f.leechOnly || !!f.tag
}

/**
 * A card section's empty state, or null when it lists cards. Cards hidden only by the search or attention filter give
 * "No cards match." with a Clear search control; otherwise the section itself is empty (an empty deck never offers to
 * clear filters).
 */
export function sectionEmpty(kind: 'own' | 'sub', shown: number, total: number): { text: string; offerClear: boolean } | null {
  if (shown > 0) return null
  if (total > 0) return { text: 'No cards match.', offerClear: true }
  return { text: kind === 'own' ? 'No cards in this deck.' : 'No cards in subdecks.', offerClear: false }
}

/** The filters with the search text, attention, suspended, leech and tag filters cleared; the current deck and Show archived are kept. */
export function clearSearch(f: LibraryFilters): LibraryFilters {
  return { ...f, q: '', attentionOnly: false, suspendedOnly: false, leechOnly: false, tag: null }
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

/**
 * Selecting a deck from the pane (a breadcrumb ancestor or a subdeck): it becomes current and the panel is expanded
 * down to it, so it is listed and marked there.
 */
export function navigateTo(decks: Deck[], expanded: readonly string[], deckId: string | null): PaneSelection {
  return { deckId, expanded: deckId ? expandTo(decks, expanded, deckId) : [...expanded] }
}

/**
 * The import panel's deck for cards that name none, when its default (the current deck) changes: until a file is
 * picked it follows the current deck; after that the user's choice is kept.
 */
export function syncFallback(chosen: string | null, defaultId: string | null, filePicked: boolean): string | null {
  return filePicked ? chosen : defaultId
}

/** The import panel's starting choices for the Library's current deck (null for All decks). */
export function importDefaults(currentDeckId: string | null, showArchived: boolean): ImportDefaults {
  return { fallbackDeckId: currentDeckId, includeArchived: showArchived }
}

/** One of a deck's daily limits and where it comes from: the deck's own override, or the Settings default. */
export interface DeckLimit {
  value: number
  source: 'custom' | 'default'
}

/** A deck's own daily limits: each override, else the Settings default. */
export function deckLimits(deck: Pick<Deck, 'new_per_day' | 'reviews_per_day'>, defaults: DailyLimits): { new: DeckLimit; review: DeckLimit } {
  const one = (override: number | null, fallback: number): DeckLimit =>
    override === null ? { value: fallback, source: 'default' } : { value: override, source: 'custom' }
  return { new: one(deck.new_per_day, defaults.newPerDay), review: one(deck.reviews_per_day, defaults.reviewsPerDay) }
}

/** The deck header's limits line, e.g. "Limits: 10 new (custom) · 300 reviews (default)"; null without an override. */
export function limitsLine(deck: Pick<Deck, 'new_per_day' | 'reviews_per_day'>, defaults: DailyLimits): string | null {
  if (deck.new_per_day === null && deck.reviews_per_day === null) return null
  const l = deckLimits(deck, defaults)
  return `Limits: ${l.new.value} new (${l.new.source}) · ${l.review.value} review${l.review.value === 1 ? '' : 's'} (${l.review.source})`
}
