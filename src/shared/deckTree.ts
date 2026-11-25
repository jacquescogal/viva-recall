import type { Deck } from './types'

/** Separator between deck names in a full path, e.g. "Solar System / Planets". */
export const PATH_SEP = ' / '

export interface DeckTreeRow {
  deck: Deck
  /** 0 for a top-level deck, 1 for its subdecks, and so on. */
  depth: number
  /** Ancestors' names and the deck's own name, top-level first, joined by " / ". */
  path: string
}

const byName = (a: Deck, b: Deck) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id)

/**
 * Orders decks as a tree: each deck followed by its subdecks (depth-first), siblings by name, ignoring case.
 * A deck whose parent is missing, or that sits on a parent cycle, is treated as top-level so it is never hidden.
 */
export function deckTree(decks: Deck[]): DeckTreeRow[] {
  const ids = new Set(decks.map((d) => d.id))
  const children = new Map<string | null, Deck[]>()
  for (const d of decks) {
    const parent = d.parent_id && ids.has(d.parent_id) && d.parent_id !== d.id ? d.parent_id : null
    const list = children.get(parent) ?? []
    list.push(d)
    children.set(parent, list)
  }
  for (const list of children.values()) list.sort(byName)

  const out: DeckTreeRow[] = []
  const seen = new Set<string>()
  const walk = (d: Deck, depth: number, prefix: string) => {
    if (seen.has(d.id)) return
    seen.add(d.id)
    const path = prefix ? prefix + PATH_SEP + d.name : d.name
    out.push({ deck: d, depth, path })
    for (const c of children.get(d.id) ?? []) walk(c, depth + 1, path)
  }
  for (const d of children.get(null) ?? []) walk(d, 0, '')
  // Decks on a cycle are unreachable from the top level: show them (and their subdecks) at the root.
  for (const d of [...decks].sort(byName)) if (!seen.has(d.id)) walk(d, 0, '')
  return out
}

/** Full " / " path of every deck, by id. */
export function deckPaths(decks: Deck[]): Map<string, string> {
  return new Map(deckTree(decks).map((r) => [r.deck.id, r.path]))
}

/**
 * A path as displayed: deeper than `levels` levels it becomes "… / " plus its last `levels` levels
 * ("A / B / C / D" → "… / B / C / D"); shorter paths are returned unchanged. Matching should still use the full path.
 */
export function shortPath(path: string, levels = 3): string {
  const parts = path.split(PATH_SEP)
  return parts.length > levels ? ['…', ...parts.slice(-levels)].join(PATH_SEP) : path
}

/** The deck itself and every deck below it, at any depth. */
export function descendantIds(decks: Deck[], deckId: string): Set<string> {
  const out = new Set<string>([deckId])
  let grew = true
  while (grew) {
    grew = false
    for (const d of decks) {
      if (d.parent_id && out.has(d.parent_id) && !out.has(d.id)) {
        out.add(d.id)
        grew = true
      }
    }
  }
  return out
}

/** Lower-cases, trims and normalises spaces, including around "/", so "a/b" and "A  /  B" compare equal to "a / b". */
export function normaliseDeckQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, PATH_SEP)
    .trim()
}

/**
 * Whether a tree row matches a search, ignoring case: a query containing "/" must occur in the deck's full path,
 * any other query in the deck's own name (so "bio" doesn't list every subdeck of "Biology").
 */
export function matchesDeck(row: DeckTreeRow, query: string): boolean {
  const q = normaliseDeckQuery(query)
  if (!q) return true
  return normaliseDeckQuery(q.includes('/') ? row.path : row.deck.name).includes(q)
}

export interface DeckOption {
  deck: Deck
  /** Indent level to show: the tree depth when browsing, 0 when searching. */
  indent: number
  /** The deck's own name when browsing the tree, its path (shortened, see `shortPath`) when searching. */
  label: string
  path: string
}

/**
 * The deck picker's list, in display order (which is also the arrow-key order).
 * With no query: the indented tree labelled by name. With a query: the matching decks (matched on the full path), flat, labelled by shortened path.
 */
export function deckOptions(rows: DeckTreeRow[], query: string, exclude: ReadonlySet<string> = new Set()): DeckOption[] {
  const searching = !!normaliseDeckQuery(query)
  return rows
    .filter((r) => !exclude.has(r.deck.id) && matchesDeck(r, query))
    .map((r) => ({ deck: r.deck, indent: searching ? 0 : r.depth, label: searching ? shortPath(r.path) : r.deck.name, path: r.path }))
}

/**
 * Whether the picker may offer to create a top-level deck named `query`:
 * not when it is blank, equals a top-level deck's name, or equals any deck's full path (ignoring case and spacing).
 */
export function canCreateTopLevel(rows: DeckTreeRow[], query: string): boolean {
  const q = normaliseDeckQuery(query)
  if (!q) return false
  return !rows.some((r) => normaliseDeckQuery(r.path) === q)
}

/**
 * What the delete dialog says about a deck's direct subdecks: with "Move" they move up a level (into
 * `parentPath`, or to the top level when null); with "Delete" they are deleted with all their cards. `archived` is how
 * many of them are effectively archived, named when above 0.
 */
export function subdeckDeleteNote(count: number, parentPath: string | null, archived = 0): string {
  const one = count === 1
  const where = parentPath ? `into “${parentPath}”` : 'to the top level'
  const incl = archived > 0 ? `, including ${archived} archived subdeck${archived === 1 ? '' : 's'},` : ''
  return `With “Move”, its ${count} subdeck${one ? '' : 's'}${incl} move${one ? 's' : ''} up a level (${where}); with “Delete”, ${one ? 'it is' : 'they are'} deleted with all ${one ? 'its' : 'their'} cards.`
}
