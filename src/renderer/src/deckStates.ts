import { deckPaths, shortPath } from '@shared/deckTree'
import type { Deck, DeckState } from '@shared/types'

/** What a deck's state badge shows: its effective state, and the ancestor it comes from when inherited. */
export type StateBadge = { state: Exclude<DeckState, 'active'>; from?: string }

/**
 * The badge for a deck that is effectively inactive or archived, or null for an active one. When the deck's own
 * state is less strict than its effective state, `from` is the path of the nearest ancestor whose own state is
 * the effective state. `decks` must contain the deck's ancestors.
 */
export function stateBadge(deck: Deck, decks: Deck[]): StateBadge | null {
  const state = deck.effective_state
  if (!state || state === 'active') return null
  if (deck.state === state) return { state }
  const byId = new Map(decks.map((d) => [d.id, d]))
  const paths = deckPaths(decks)
  const seen = new Set<string>([deck.id])
  for (let p = deck.parent_id ? byId.get(deck.parent_id) : undefined; p && !seen.has(p.id); p = p.parent_id ? byId.get(p.parent_id) : undefined) {
    seen.add(p.id)
    if (p.state === state) return { state, from: paths.get(p.id) ?? p.name }
  }
  return { state }
}

const LABELS: Record<DeckState, string> = { active: 'Active', inactive: 'Inactive', archived: 'Archived' }

/** "Archived", or "Inactive · from Biology" for an inherited state, the ancestor's path shortened unless `full`. */
export function badgeText(b: StateBadge, full = false): string {
  return b.from ? `${LABELS[b.state]} · from ${full ? b.from : shortPath(b.from)}` : LABELS[b.state]
}

/**
 * The state control for the Library's current deck (in the content pane header): an own-archived deck offers only Unarchive (back to active);
 * any other deck a choice between Active, Inactive and Archive.
 */
export function stateControl(deck: Deck): { kind: 'unarchive' } | { kind: 'choose'; options: { value: DeckState; label: string }[] } {
  if (deck.state === 'archived') return { kind: 'unarchive' }
  return {
    kind: 'choose',
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
      { value: 'archived', label: 'Archive' }
    ]
  }
}

/** How a deck picker marks a deck: dimmed "inactive", "archived" (only listed when asked for), or not at all. */
export function pickerMark(deck: Deck): 'inactive' | 'archived' | null {
  return deck.effective_state === 'inactive' || deck.effective_state === 'archived' ? deck.effective_state : null
}

export const isArchived = (deck: Deck | undefined) => deck?.effective_state === 'archived'

/** Full paths of the given decks that are effectively archived, in the given order. */
export function archivedPaths(deckIds: string[], decks: Deck[]): string[] {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const paths = deckPaths(decks)
  return deckIds.filter((id) => isArchived(byId.get(id))).map((id) => paths.get(id) ?? '')
}

/** The import flash's note about archived decks, by shortened path, e.g. " · Physics is archived", or "" when there are none. */
export function archivedNote(paths: string[]): string {
  if (!paths.length) return ''
  return ` · ${paths.map((p) => shortPath(p)).join(', ')} ${paths.length === 1 ? 'is' : 'are'} archived`
}
