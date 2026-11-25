import { deckTree, descendantIds, shortPath } from '@shared/deckTree'
import type { Card, Deck } from '@shared/types'
import { isArchived } from './deckStates'

/** One deck as the deck navigation panel lists it. */
export interface NavRow {
  deck: Deck
  /** 0 for a top-level deck, 1 for its subdecks, and so on. */
  depth: number
  /** Full " / " path, for the tooltip. */
  path: string
  /** Whether it has subdecks that are listed (so it gets an expand control). */
  hasChildren: boolean
  expanded: boolean
}

/**
 * The decks the panel lists, in tree order (below the "All decks" root): archived decks only with `showArchived`,
 * and a deck's subdecks only while it is expanded. Kept pure so a later search (deck names) can filter the same rows.
 */
export function navRows(decks: Deck[], expanded: readonly string[], showArchived: boolean): NavRow[] {
  const listed = showArchived ? decks : decks.filter((d) => !isArchived(d))
  const open = new Set(expanded)
  const rows = deckTree(listed)
  const parents = new Set(rows.map((r) => r.deck.parent_id).filter((id): id is string => !!id))
  const out: NavRow[] = []
  // Depth of the shallowest collapsed ancestor still in effect; rows deeper than it are hidden.
  let hiddenBelow = Infinity
  for (const r of rows) {
    if (r.depth <= hiddenBelow) hiddenBelow = Infinity
    if (r.depth > hiddenBelow) continue
    const hasChildren = parents.has(r.deck.id)
    const isOpen = hasChildren && open.has(r.deck.id)
    out.push({ deck: r.deck, depth: r.depth, path: r.path, hasChildren, expanded: isOpen })
    if (!isOpen) hiddenBelow = r.depth
  }
  return out
}

/** Expands a collapsed deck or collapses an expanded one. */
export function toggleExpanded(expanded: readonly string[], deckId: string): string[] {
  return expanded.includes(deckId) ? expanded.filter((id) => id !== deckId) : [...expanded, deckId]
}

/** The deck's ancestors, nearest first. Stops on a missing parent or a cycle. */
export function ancestorIds(decks: Deck[], deckId: string): string[] {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const out: string[] = []
  const seen = new Set([deckId])
  for (let p = byId.get(deckId)?.parent_id; p && byId.has(p) && !seen.has(p); p = byId.get(p)?.parent_id) {
    seen.add(p)
    out.push(p)
  }
  return out
}

/**
 * `expanded` plus every ancestor of the deck, so the deck is listed in the panel. With `includeSelf`, the deck itself
 * is expanded too when it has subdecks, so they are listed below it.
 */
export function expandTo(decks: Deck[], expanded: readonly string[], deckId: string, opts: { includeSelf?: boolean } = {}): string[] {
  const chain = ancestorIds(decks, deckId).reverse()
  if (opts.includeSelf && decks.some((d) => d.parent_id === deckId && d.id !== deckId)) chain.push(deckId)
  const add = chain.filter((id) => !expanded.includes(id))
  return add.length ? [...expanded, ...add] : [...expanded]
}

/** How many of `cards` each deck's entry covers (its own cards and its subdecks'), by deck id. Decks with none are 0. */
export function subtreeCounts(cards: readonly Card[], decks: Deck[]): Map<string, number> {
  const own = new Map<string, number>()
  for (const c of cards) own.set(c.deck_id, (own.get(c.deck_id) ?? 0) + 1)
  const out = new Map<string, number>()
  for (const d of decks) {
    let n = 0
    for (const id of descendantIds(decks, d.id)) n += own.get(id) ?? 0
    out.set(d.id, n)
  }
  return out
}

/** The deepest deck that is, or contains, every given deck; null (All decks) when they share none or none are given. */
export function commonAncestor(decks: Deck[], deckIds: readonly string[]): string | null {
  const known = new Set(decks.map((d) => d.id))
  const ids = deckIds.filter((id) => known.has(id))
  if (!ids.length || ids.length !== deckIds.length) return null
  // Each deck's chain from the top level down to itself; the common prefix ends at the answer.
  const chains = ids.map((id) => [...ancestorIds(decks, id).reverse(), id])
  let common: string | null = null
  for (let i = 0; chains.every((c) => i < c.length && c[i] === chains[0][i]); i++) common = chains[0][i]
  return common
}

/**
 * The current deck as the Library should use it: null (All decks) when `deckId` is null or no longer exists; when it
 * is effectively archived and archived decks are hidden, its nearest listed ancestor (or null).
 */
export function currentDeck(decks: Deck[], deckId: string | null, showArchived: boolean): string | null {
  if (!deckId) return null
  const byId = new Map(decks.map((d) => [d.id, d]))
  if (!byId.has(deckId)) return null
  if (showArchived || !isArchived(byId.get(deckId))) return deckId
  return ancestorIds(decks, deckId).find((id) => !isArchived(byId.get(id))) ?? null
}

/** The import flash's list of decks that received cards, in tree order by shortened path, e.g. " into A / B, C"; "" for none. */
export function importedInto(deckIds: readonly string[], decks: Deck[]): string {
  const want = new Set(deckIds)
  const names = deckTree(decks).filter((r) => want.has(r.deck.id)).map((r) => r.path)
  return names.length ? ` into ${names.map((p) => shortPath(p)).join(', ')}` : ''
}
