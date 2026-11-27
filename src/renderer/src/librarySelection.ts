import { shortPath } from '@shared/deckTree'
import type { Card } from '@shared/types'
import type { LibraryFilters } from './libraryFilter'

/** Library row selection: a set of card ids, only ever counted against the cards currently shown. */
export type Selection = ReadonlySet<string>

export const NO_SELECTION: Selection = new Set()

/** Ticks or unticks one card. */
export function toggleId(sel: Selection, id: string): Selection {
  const next = new Set(sel)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** The selected ids that are among the shown cards, in shown order. */
export function selectedShown(sel: Selection, shownIds: readonly string[]): string[] {
  return shownIds.filter((id) => sel.has(id))
}

/** State of the header checkbox: none, some (mixed) or all of the shown cards selected. */
export function selectAllState(sel: Selection, shownIds: readonly string[]): 'none' | 'some' | 'all' {
  const n = selectedShown(sel, shownIds).length
  return n === 0 ? 'none' : n === shownIds.length ? 'all' : 'some'
}

/**
 * A table's header checkbox: selects every card that table shows, or unselects them when all of them already are.
 * Cards selected in another table (the pane's other card section) stay selected.
 */
export function toggleAllShown(sel: Selection, shownIds: readonly string[]): Selection {
  const next = new Set(sel)
  if (selectAllState(sel, shownIds) === 'all') for (const id of shownIds) next.delete(id)
  else for (const id of shownIds) next.add(id)
  return next
}

/** A stable key for the filters; the selection is cleared whenever it changes. */
export function filtersKey(f: LibraryFilters): string {
  return JSON.stringify([f.deckId, f.q, f.attentionOnly, !!f.showArchived, !!f.suspendedOnly, !!f.leechOnly, f.tag ?? null])
}

/** Flash after a move, naming the deck by its path (shortened to its last 3 levels when deeper). */
export function movedMessage(count: number, deckPath: string): string {
  return `Moved ${count} card${count === 1 ? '' : 's'} to ${shortPath(deckPath)}`
}

/** Flash after a bulk suspend, unsuspend or bury, e.g. "Suspended 12 cards" or "Buried 1 card until tomorrow". */
export function bulkMessage(action: 'suspend' | 'unsuspend' | 'bury', count: number): string {
  const verb = action === 'suspend' ? 'Suspended' : action === 'unsuspend' ? 'Unsuspended' : 'Buried'
  return `${verb} ${count} card${count === 1 ? '' : 's'}${action === 'bury' ? ' until tomorrow' : ''}`
}

/** Decks to leave out of the Move picker: the one deck every selected card is already in, if there is one. */
export function moveExclude(cards: readonly Card[], ids: readonly string[]): string[] {
  const want = new Set(ids)
  const decks = new Set(cards.filter((c) => want.has(c.id)).map((c) => c.deck_id))
  return decks.size === 1 ? [...decks] : []
}

/**
 * Flash after a bulk tag edit on `selected` cards of which `changed` changed, e.g. "Added “exam-2” to 3 cards" or
 * "Removed “a”, “b” from 1 card"; when none changed, "All 3 cards already have “x”" or "None of the 3 cards had “x”".
 */
export function taggedMessage(action: 'add' | 'remove', tags: readonly string[], changed: number, selected: number = changed): string {
  const names = tags.map((t) => `“${t}”`).join(', ')
  if (changed === 0) {
    if (action === 'add') return selected === 1 ? `The card already has ${names}` : `All ${selected} cards already have ${names}`
    return selected === 1 ? `The card didn’t have ${names}` : `None of the ${selected} cards had ${names}`
  }
  return `${action === 'add' ? 'Added' : 'Removed'} ${names} ${action === 'add' ? 'to' : 'from'} ${changed} card${changed === 1 ? '' : 's'}`
}
