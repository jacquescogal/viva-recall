import { deckTree, descendantIds, matchesDeck, normaliseDeckQuery, shortPath } from '@shared/deckTree'
import type { Card, CardSearchHit, Deck } from '@shared/types'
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
  /** Set on search results (see `searchRows`): true for a matching deck, false for an ancestor listed for context. */
  match?: boolean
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

/**
 * The panel's rows while its search box holds `query`: every listed deck that matches (by name, or by full path when
 * the query has "/", see `matchesDeck`) and all its ancestors, in tree order, ancestors shown expanded. It ignores the
 * remembered expansion, so clearing the search brings that back unchanged.
 */
export function searchRows(decks: Deck[], query: string, showArchived: boolean): NavRow[] {
  const listed = showArchived ? decks : decks.filter((d) => !isArchived(d))
  const rows = deckTree(listed)
  const matches = new Set(rows.filter((r) => matchesDeck(r, query)).map((r) => r.deck.id))
  const keep = new Set(matches)
  for (const id of matches) for (const a of ancestorIds(listed, id)) keep.add(a)
  const parents = new Set(rows.filter((r) => keep.has(r.deck.id)).map((r) => r.deck.parent_id))
  return rows
    .filter((r) => keep.has(r.deck.id))
    .map((r) => {
      const hasChildren = parents.has(r.deck.id)
      return { deck: r.deck, depth: r.depth, path: r.path, hasChildren, expanded: hasChildren, match: matches.has(r.deck.id) }
    })
}

/**
 * The search highlight after an arrow key: the next (`dir` 1) or previous (-1) matching deck, stopping at the ends.
 * With no highlight (or one no longer among the matches), Down goes to the first match and Up to the last.
 */
export function moveHighlight(rows: readonly NavRow[], highlighted: string | null, dir: 1 | -1): string | null {
  const ids = rows.filter((r) => r.match).map((r) => r.deck.id)
  if (!ids.length) return null
  const i = highlighted ? ids.indexOf(highlighted) : -1
  if (i < 0) return dir === 1 ? ids[0] : ids[ids.length - 1]
  return ids[Math.max(0, Math.min(ids.length - 1, i + dir))]
}

/** The deck Enter selects from the search results: the highlighted match, else the first match; null when none. */
export function enterTarget(rows: readonly NavRow[], highlighted: string | null): string | null {
  const matches = rows.filter((r) => r.match)
  return (matches.find((r) => r.deck.id === highlighted) ?? matches[0])?.deck.id ?? null
}

/**
 * A matching deck's name split around the part the query matched, for highlighting: [before, match, after]. A path
 * query (with "/") highlights the whole name, as does a name whose spacing differs from the query.
 */
export function nameHighlight(name: string, query: string): [string, string, string] {
  const q = normaliseDeckQuery(query)
  const at = q && !q.includes('/') ? name.toLowerCase().indexOf(q) : -1
  // Lower-casing can change a name's length (e.g. "İ"), so the index only holds when the slice really is the match.
  if (at < 0 || name.slice(at, at + q.length).toLowerCase() !== q) return ['', name, '']
  return [name.slice(0, at), name.slice(at, at + q.length), name.slice(at + q.length)]
}

/** Card search matches under one deck, as the panel lists them (see `groupCardHits`). */
export interface CardHitGroup {
  deck: Deck
  /** The deck's full " / " path. */
  path: string
  hits: CardSearchHit[]
}

/** Card search matches grouped by deck, groups in deck tree order, each keeping the hits' order. Unknown decks are dropped. */
export function groupCardHits(hits: readonly CardSearchHit[], decks: Deck[]): CardHitGroup[] {
  const byDeck = new Map<string, CardSearchHit[]>()
  for (const h of hits) byDeck.set(h.deck_id, [...(byDeck.get(h.deck_id) ?? []), h])
  return deckTree(decks)
    .filter((r) => byDeck.has(r.deck.id))
    .map((r) => ({ deck: r.deck, path: r.path, hits: byDeck.get(r.deck.id)! }))
}

/** Lower-cases ASCII letters only, as the main process's card search compares them; keeps the length. */
const asciiLower = (text: string) => text.replace(/[A-Z]/g, (c) => c.toLowerCase())

/**
 * Card text as a snippet for a two-line result in the deck panel, split around the first match of the query
 * (whitespace collapsed in both): [before, match, after]. When the match ends within `fit` characters (what two lines
 * of the 240px panel can show) the snippet starts at the beginning of the text; otherwise it keeps a word-aligned lead
 * of up to `lead` characters, fewer for a long match so lead and match still fit, marked "…". When that would leave
 * fewer than 10 characters of lead, the match nearly fills the two lines on its own, so the snippet starts at the
 * match after just "…". At most `trail` characters follow the match. With no match, the start of the text.
 */
export function textSnippet(text: string, query: string, lead = 40, trail = 80, fit = 52): [string, string, string] {
  const line = text.replace(/\s+/g, ' ').trim()
  const q = query.replace(/\s+/g, ' ').trim()
  // Cut points never split a surrogate pair (e.g. an emoji): a start moves past a low surrogate, an end before it.
  const low = (i: number) => /[\uDC00-\uDFFF]/.test(line[i] ?? '')
  const startAt = (i: number) => (low(i) ? i + 1 : i)
  const endAt = (i: number) => (low(i) ? i - 1 : i)
  const at = q ? asciiLower(line).indexOf(asciiLower(q)) : -1
  if (at < 0) return [line.length > fit + trail ? `${line.slice(0, endAt(fit + trail))}…` : line, '', '']
  const end = at + q.length
  // Room for a lead beside "…" and the match; a lead of under 10 characters says little, so none is kept then.
  const room = fit - 1 - q.length
  const keep = room >= Math.min(10, lead) ? Math.min(lead, room) : 0
  let before = line.slice(0, at)
  // Cut only when the match would not show within two lines, starting the lead at a word when one begins inside it.
  if (end > fit && at > (keep ? keep + 2 : 1)) {
    const from = startAt(at - keep)
    const cut = line.slice(from, at)
    const rest = cut.slice(cut.indexOf(' ') + 1)
    const word = /\S/.test(line[from - 1] ?? '') && cut.includes(' ') && rest.trim() ? rest : cut
    before = `…${word.trimStart()}`
  }
  const after = line.length - end > trail ? `${line.slice(end, endAt(end + trail)).trimEnd()}…` : line.slice(end)
  return [before, line.slice(at, end), after]
}

/**
 * The remembered expansion after the user selects `deckId` in the panel: while searching, the deck's ancestors are
 * expanded too (not the deck itself), so it is still listed once the search is cleared; otherwise, or for All decks
 * (null), unchanged.
 */
export function selectFromSearch(decks: Deck[], expanded: readonly string[], deckId: string | null, searching: boolean): string[] {
  return searching && deckId ? expandTo(decks, expanded, deckId) : [...expanded]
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

/** What a key pressed on a deck tree entry does (see `treeKey`); `null` ids are "All decks". */
export type TreeAction = { focus: string | null } | { toggle: string } | { select: string | null }

/** The keys the deck tree handles itself (ARIA tree pattern); the others pass through. */
export const TREE_KEYS: ReadonlySet<string> = new Set(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' '])

/**
 * The deck tree's response to `key` with focus on entry `at` (null for "All decks", listed first, beside the top-level
 * decks): ↓/↑ the next/previous entry, Home/End the first/last; → expands a collapsed deck or moves to its first
 * subdeck, ← collapses an expanded deck or moves to its parent; Enter/Space selects. While `searching`, rows show their
 * ancestors expanded without a toggle, so → and ← only move. Null when the key does nothing there (e.g. ↓ on the last).
 */
export function treeKey(rows: readonly NavRow[], at: string | null, key: string, searching: boolean): TreeAction | null {
  const ids: (string | null)[] = [null, ...rows.map((r) => r.deck.id)]
  const i = Math.max(0, ids.indexOf(at))
  const row = i > 0 ? rows[i - 1] : undefined
  switch (key) {
    case 'ArrowDown':
      return i < ids.length - 1 ? { focus: ids[i + 1] } : null
    case 'ArrowUp':
      return i > 0 ? { focus: ids[i - 1] } : null
    case 'Home':
      return { focus: ids[0] }
    case 'End':
      return { focus: ids[ids.length - 1] }
    case 'ArrowRight':
      if (!row?.hasChildren) return null
      if (!row.expanded) return searching ? null : { toggle: row.deck.id }
      return rows[i] && rows[i].depth > row.depth ? { focus: rows[i].deck.id } : null
    case 'ArrowLeft': {
      if (!row) return null
      if (row.hasChildren && row.expanded && !searching) return { toggle: row.deck.id }
      for (let j = i - 2; j >= 0; j--) if (rows[j].depth < row.depth) return { focus: rows[j].deck.id }
      return null
    }
    case 'Enter':
    case ' ':
      return { select: at }
    default:
      return null
  }
}
