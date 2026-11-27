import { describe, expect, it } from 'vitest'
import { shortPath, subdeckDeleteNote } from '@shared/deckTree'
import type { Card, Deck } from '@shared/types'
import { navRows, subtreeCounts } from './deckNav'
import { EMPTY_FILTERS, filterCards, visibleCards, type LibraryFilters } from './libraryFilter'
import { movedMessage, NO_SELECTION, selectedShown, toggleAllShown, toggleId } from './librarySelection'
import { parseDelimited } from '../../main/import/delimited'
import { buildPlan } from '../../main/import/plan'
import { memoryRepo } from '../../main/testing/helpers'
import {
  afterCreate,
  afterDelete,
  afterMove,
  breadcrumb,
  breadcrumbText,
  clearSearch,
  deckFacts,
  deckLimits,
  importDefaults,
  limitsLine,
  navigateTo,
  paneSections,
  relativeDeckNames,
  searching,
  sectionCount,
  sectionEmpty,
  subdeckRows,
  syncFallback
} from './deckPane'

const deck = (id: string, name: string, parent_id: string | null = null, state: Deck['state'] = 'active', effective_state = state): Deck =>
  ({ id, name, parent_id, created_at: '', state, effective_state }) as Deck
const names = (rows: { deck: Deck; depth: number }[]) => rows.map((r) => `${'-'.repeat(r.depth)}${r.deck.name}`)

// A > B > (B1, B2 archived); C at the top level.
const decks = [
  deck('a', 'A'),
  deck('b', 'B', 'a'),
  deck('b1', 'B1', 'b'),
  deck('b2', 'B2', 'b', 'archived'),
  deck('c', 'C')
]
// Rolled-up counts: A has 1 card of its own, B 2, B1 3, B2 4.
const stats = { a: { cards: 10, due: 5 }, b: { cards: 9, due: 4 }, b1: { cards: 3, due: 1 }, b2: { cards: 4, due: 0 }, c: { cards: 0, due: 0 } }

describe('deckFacts', () => {
  it('rolled-up counts, own cards and parent path', () => {
    const f = deckFacts(decks, stats, 'b')!
    expect(f).toMatchObject({ path: 'A / B', parentPath: 'A', cards: 9, due: 4, subdecks: 2, ownCards: 2 })
    expect(deckFacts(decks, stats, 'a')).toMatchObject({ cards: 10, ownCards: 1, parentPath: null, subdecks: 1 })
  })

  it('counts archived subdecks for the delete dialog', () => {
    const f = deckFacts(decks, stats, 'b')!
    expect(f.archivedSubdecks).toBe(1)
    expect(subdeckDeleteNote(f.subdecks, f.parentPath, f.archivedSubdecks)).toContain('its 2 subdecks, including 1 archived subdeck,')
    expect(deckFacts(decks, stats, 'a')!.archivedSubdecks).toBe(0)
  })

  it('the deck and its subdecks are not move targets; other targets exclude archived decks', () => {
    const f = deckFacts(decks, stats, 'a')!
    expect(new Set(f.notTargets)).toEqual(new Set(['a', 'b', 'b1', 'b2']))
    expect(f.otherDecks).toBe(1)
    // B can go to A or C (not B1/B2).
    expect(deckFacts(decks, stats, 'b')!.otherDecks).toBe(2)
  })

  it('unknown deck', () => expect(deckFacts(decks, stats, 'gone')).toBeNull())
})

describe('breadcrumb', () => {
  const deep = [deck('w', 'W'), deck('x', 'X', 'w'), deck('y', 'Y', 'x'), deck('z', 'Z', 'y')]

  it('A / B / C / D reads "… / B / C / D", with the ancestors as links and the full path as tooltip', () => {
    const b = breadcrumb(deep, 'z')!
    expect(breadcrumbText(b)).toBe('… / X / Y / Z')
    expect(b.path).toBe('W / X / Y / Z')
    expect(b.truncated).toBe(true)
    expect(b.crumbs.map((c) => [c.id, c.current])).toEqual([
      ['x', false],
      ['y', false],
      ['z', true]
    ])
  })

  it('clicking an ancestor ("X") makes it current and lists it in the panel', () => {
    const next = navigateTo(deep, [], 'x')
    expect(next.deckId).toBe('x')
    expect(names(navRows(deep, next.expanded, false))).toEqual(['W', '-X'])
    expect(breadcrumbText(breadcrumb(deep, next.deckId)!)).toBe('W / X')
  })

  it('a top-level deck has no links; All decks and unknown decks have no breadcrumb', () => {
    expect(breadcrumb(decks, 'a')).toEqual({ crumbs: [{ id: 'a', name: 'A', current: true }], truncated: false, path: 'A' })
    expect(breadcrumbText(breadcrumb(decks, 'b')!)).toBe('A / B')
    expect(breadcrumb(decks, null)).toBeNull()
    expect(breadcrumb(decks, 'gone')).toBeNull()
  })

  it('a renamed deck shows its new name', () => {
    const renamed = decks.map((d) => (d.id === 'b' ? { ...d, name: 'Bee' } : d))
    expect(breadcrumbText(breadcrumb(renamed, 'b')!)).toBe('A / Bee')
    expect(names(navRows(renamed, ['a'], false))).toEqual(['A', '-Bee', 'C'])
  })
})

// The acceptance example: A has subdeck B; 2 cards directly in A and 3 in B; one of each mentions "orbit".
const card = (id: string, deck_id: string, question = id, status: Card['status'] = 'ready') => ({ id, deck_id, question, answer: '', status }) as Card
const ab = [deck('a', 'A'), deck('b', 'B', 'a'), deck('c', 'C')]
const abCards = [card('a1', 'a', 'orbit of Mars'), card('a2', 'a'), card('b1', 'b', 'low orbit'), card('b2', 'b'), card('b3', 'b')]
/** What the Library does: the visible cards, those in the current deck, and those shown under all filters. */
const pane = (f: LibraryFilters, cards = abCards, ds = ab) => {
  const all = visibleCards(cards, ds, f.showArchived)
  const inDeck = filterCards(all, clearSearch(f), ds)
  const shown = filterCards(all, f, ds)
  return { all, shown, ...paneSections(shown, inDeck, f.deckId) }
}

describe('paneSections', () => {
  it('A selected: Subdecks lists B, In this deck 2 cards, In subdecks 3 cards with deck "B"', () => {
    const p = pane({ ...EMPTY_FILTERS, deckId: 'a' })
    const rows = subdeckRows(ab, 'a', false, subtreeCounts(p.all, ab), {})
    expect(rows.map((r) => [r.deck.name, r.cards])).toEqual([['B', 3]])
    expect(p.own.map((c) => c.id)).toEqual(['a1', 'a2'])
    expect(p.sub.map((c) => c.id)).toEqual(['b1', 'b2', 'b3'])
    const labels = relativeDeckNames(ab, 'a')
    expect(p.sub.map((c) => labels.get(c.deck_id))).toEqual(['B', 'B', 'B'])
    expect([sectionCount(rows.length, rows.length, false), sectionCount(p.own.length, p.ownTotal, false), sectionCount(p.sub.length, p.subTotal, false)]).toEqual(['1', '2', '3'])
    // Export covers both sections.
    expect(p.shown).toHaveLength(5)
  })

  it('the suspended filter narrows the sections like a search ("N of M")', () => {
    const f = { ...EMPTY_FILTERS, deckId: 'a', suspendedOnly: true }
    expect(searching(f)).toBe(true)
    expect(searching(EMPTY_FILTERS)).toBe(false)
    expect(searching({ ...EMPTY_FILTERS, tag: 'formula' })).toBe(true)
  })

  it('searching "orbit" filters both card sections and their counts', () => {
    const f = { ...EMPTY_FILTERS, deckId: 'a', q: 'orbit' }
    const p = pane(f)
    expect(searching(f)).toBe(true)
    expect(p.own.map((c) => c.id)).toEqual(['a1'])
    expect(p.sub.map((c) => c.id)).toEqual(['b1'])
    expect(sectionCount(p.own.length, p.ownTotal, true)).toBe('1 of 2')
    expect(sectionCount(p.sub.length, p.subTotal, true)).toBe('1 of 3')
    expect(p.shown).toHaveLength(2)
  })

  it('the attention filter applies to both sections', () => {
    const cards = [card('a1', 'a', 'x', 'failed'), card('a2', 'a'), card('b1', 'b', 'y', 'needs_attention'), card('b2', 'b')]
    const p = pane({ ...EMPTY_FILTERS, deckId: 'a', attentionOnly: true }, cards)
    expect([p.own.map((c) => c.id), p.sub.map((c) => c.id)]).toEqual([['a1'], ['b1']])
  })

  it('a deck without subdecks: Subdecks and In subdecks are empty', () => {
    const p = pane({ ...EMPTY_FILTERS, deckId: 'b' })
    expect(subdeckRows(ab, 'b', false, subtreeCounts(p.all, ab), {})).toEqual([])
    expect(p.sub).toEqual([])
    expect(sectionEmpty('sub', p.sub.length, p.subTotal)).toEqual({ text: 'No cards in subdecks.', offerClear: false })
    expect(sectionEmpty('own', p.own.length, p.ownTotal)).toBeNull()
  })

  it('an empty deck shows the empty-deck state, never "No cards match" with a clear control', () => {
    const p = pane({ ...EMPTY_FILTERS, deckId: 'c', q: 'orbit' })
    expect(sectionEmpty('own', p.own.length, p.ownTotal)).toEqual({ text: 'No cards in this deck.', offerClear: false })
    expect(sectionEmpty('sub', p.sub.length, p.subTotal)).toEqual({ text: 'No cards in subdecks.', offerClear: false })
  })

  it('cards hidden by the search say "No cards match"; Clear search keeps the deck', () => {
    const f: LibraryFilters = { ...EMPTY_FILTERS, deckId: 'a', q: 'zzz', attentionOnly: true, showArchived: true, suspendedOnly: true, leechOnly: true, tag: 'formula' }
    const p = pane(f)
    expect(sectionEmpty('own', p.own.length, p.ownTotal)).toEqual({ text: 'No cards match.', offerClear: true })
    expect(clearSearch(f)).toEqual({ deckId: 'a', q: '', attentionOnly: false, showArchived: true, suspendedOnly: false, leechOnly: false, tag: null })
  })

  it('All decks: Decks lists the top-level decks, Cards every card with its full deck path, no In this deck', () => {
    const p = pane(EMPTY_FILTERS)
    expect(subdeckRows(ab, null, false, subtreeCounts(p.all, ab), {}).map((r) => [r.deck.name, r.cards])).toEqual([
      ['A', 5],
      ['C', 0]
    ])
    expect(p.own).toEqual([])
    expect(p.ownTotal).toBe(0)
    expect(p.sub).toHaveLength(5)
    expect(relativeDeckNames(ab, null).get('b')).toBe('A / B')
  })

  it('cards selected across both sections all move, and the flash counts them', () => {
    const p = pane({ ...EMPTY_FILTERS, deckId: 'a' })
    // Tick a1 under In this deck, then b2 and b3 under In subdecks.
    const sel = ['a1', 'b2', 'b3'].reduce(toggleId, NO_SELECTION)
    expect(toggleAllShown(sel, p.own.map((c) => c.id)).has('b2')).toBe(true)
    const ids = selectedShown(sel, p.shown.map((c) => c.id))
    expect(ids).toEqual(['a1', 'b2', 'b3'])
    expect(movedMessage(ids.length, 'C')).toBe('Moved 3 cards to C')
  })
})

describe('subdeckRows', () => {
  it('direct subdecks by name with card and due counts; archived ones only with Show archived', () => {
    const counts = new Map([
      ['b1', 3],
      ['b2', 4]
    ])
    const rows = subdeckRows(decks, 'b', false, counts, stats)
    expect(rows.map((r) => [r.deck.id, r.path, r.cards, r.due])).toEqual([['b1', 'A / B / B1', 3, 1]])
    expect(subdeckRows(decks, 'b', true, counts, stats).map((r) => r.deck.id)).toEqual(['b1', 'b2'])
    // Only direct children: B1 is not listed under A.
    expect(subdeckRows(decks, 'a', true, counts, stats).map((r) => r.deck.id)).toEqual(['b'])
  })
})

describe('relativeDeckNames', () => {
  it('paths relative to the current deck, shortened in the column, full in the tooltip', () => {
    const deep = [deck('a', 'A'), deck('b', 'B', 'a'), deck('c', 'C', 'b'), deck('d', 'D', 'c'), deck('e', 'E', 'd'), deck('z', 'Z')]
    const rel = relativeDeckNames(deep, 'a')
    expect(rel.get('b')).toBe('B')
    expect(rel.get('e')).toBe('B / C / D / E')
    expect(shortPath(rel.get('e')!)).toBe('… / C / D / E')
    // Only the deck's subdecks.
    expect(rel.has('a')).toBe(false)
    expect(rel.has('z')).toBe(false)
  })
})

describe('syncFallback', () => {
  it('the import panel follows the current deck until a file is picked', () => {
    // Opened with B current, then C selected before choosing a file.
    expect(syncFallback('b', 'c', false)).toBe('c')
    expect(syncFallback('b', null, false)).toBeNull()
    // After a file is picked the user's choice is kept.
    expect(syncFallback('b', 'c', true)).toBe('b')
  })
})

describe('afterCreate', () => {
  it('New deck on All decks: the top-level deck becomes current, nothing else expands', () => {
    const created = deck('p', 'Physics')
    const next = afterCreate(decks, [], created)
    expect(next).toEqual({ deckId: 'p', expanded: [] })
    expect(names(navRows([...decks, created], next.expanded, false))).toEqual(['A', 'C', 'Physics'])
  })

  it('a new subdeck of B becomes current, listed under its expanded parent', () => {
    const created = deck('x', 'X', 'b')
    const next = afterCreate(decks, [], created)
    expect(next.deckId).toBe('x')
    expect(new Set(next.expanded)).toEqual(new Set(['a', 'b']))
    expect(names(navRows([...decks, created], next.expanded, false))).toEqual(['A', '-B', '--B1', '--X', 'C'])
  })
})

describe('afterMove', () => {
  it('B moved under C stays current, C expands, the title reads C / B', () => {
    const moved = { ...decks[1], parent_id: 'c' }
    const next = afterMove(decks, ['a'], moved)
    expect(next.deckId).toBe('b')
    expect(next.expanded).toEqual(['a', 'c'])
    const after = decks.map((d) => (d.id === 'b' ? moved : d))
    expect(names(navRows(after, next.expanded, false))).toEqual(['A', 'C', '-B'])
    expect(breadcrumbText(breadcrumb(after, 'b')!)).toBe('C / B')
  })

  it('moved to the top level', () => {
    const moved = { ...decks[1], parent_id: null }
    expect(afterMove(decks, ['a'], moved)).toEqual({ deckId: 'b', expanded: ['a'] })
  })
})

describe('afterDelete', () => {
  it('deleting B with Move selects A, whose list now has B\'s subdecks', () => {
    const next = afterDelete(decks, ['a', 'b'], 'b', 'move')
    expect(next).toEqual({ deckId: 'a', expanded: ['a'] })
    // The repo lifts B's subdecks into A.
    const after = decks.filter((d) => d.id !== 'b').map((d) => (d.parent_id === 'b' ? { ...d, parent_id: 'a' } : d))
    expect(names(navRows(after, next.expanded, true))).toEqual(['A', '-B1', '-B2', 'C'])
  })

  it('deleting with its cards drops the whole subtree from the expanded list', () => {
    expect(afterDelete(decks, ['a', 'b', 'b1'], 'b', 'delete_cards')).toEqual({ deckId: 'a', expanded: ['a'] })
  })

  it('deleting a top-level deck selects All decks', () => {
    expect(afterDelete(decks, ['a'], 'c', 'move')).toEqual({ deckId: null, expanded: ['a'] })
  })
})

describe('importDefaults', () => {
  it('with B current, the import preview defaults to deck B', () => {
    const d = importDefaults('b', false)
    expect(d).toEqual({ fallbackDeckId: 'b', includeArchived: false })
    // The preview assigns that deck to cards that name none, so nothing more needs choosing.
    const existing = { decks: decks.map((x) => ({ id: x.id, name: x.name, parent_id: x.parent_id })), questions: [] }
    const p = buildPlan(parseDelimited('What is ATP?,Energy currency\n'), { fallbackDeckId: d.fallbackDeckId }, existing)
    expect(p.needsFallback).toBe(false)
    expect(p.cards[0]).toMatchObject({ deckId: 'b', deckName: 'A / B' })
  })

  it('with All decks current, nothing is preselected and the preview asks for a deck', () => {
    const d = importDefaults(null, false)
    expect(d.fallbackDeckId).toBeNull()
    const p = buildPlan(parseDelimited('What is ATP?,Energy currency\n'), { fallbackDeckId: d.fallbackDeckId }, { decks: [], questions: [] })
    expect(p.needsFallback).toBe(true)
  })

  it('lists archived decks in the import picker while Show archived is on', () => {
    expect(importDefaults('b2', true)).toEqual({ fallbackDeckId: 'b2', includeArchived: true })
  })
})

describe('subdeck due counts', () => {
  const at = '2026-01-06T00:00:00.000Z'
  type Sub = 'b1' | 'b2'
  /** A > B > (B1, B2); B has one card of its own and each `due` entry adds a due card to that subdeck. */
  function rows(opts: { archive?: ('b' | Sub)[]; due?: Sub[]; showArchived?: boolean }) {
    const { archive = [], due = ['b1', 'b1', 'b2', 'b2'], showArchived = false } = opts
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const ids = { b: b.id, b1: repo.createDeck('B1', b.id).id, b2: repo.createDeck('B2', b.id).id }
    repo.createCard(b.id, 'q', 'a', { status: 'ready' })
    for (const d of due) {
      const c = repo.createCard(ids[d], 'q', 'a', { status: 'ready' })
      repo.setFsrsState(c.id, { s: 1 }, '2026-01-05T00:00:00.000Z')
    }
    for (const k of archive) repo.setDeckState(ids[k], 'archived')
    // As the Library loads them: archived decks and their cards included, then filtered by Show archived.
    const ds = repo.listDecks({ includeArchived: true })
    const all = visibleCards(repo.listCards(undefined, { includeArchived: true }), ds, showArchived)
    return subdeckRows(ds, a.id, showArchived, subtreeCounts(all, ds), repo.deckStats(at)).map((r) => [r.deck.name, r.cards, r.due])
  }

  it('a subdeck whose only due cards are in an archived child shows 0 due with Show archived off', () => {
    expect(rows({ archive: ['b1'], due: ['b1', 'b1'] })).toEqual([['B', 1, 0]])
  })

  it('due and card counts both leave out an archived child', () => {
    // B lists its own card and B2's two; B1's two due cards are hidden and not counted.
    expect(rows({ archive: ['b1'] })).toEqual([['B', 3, 2]])
  })

  it('active descendants still count', () => {
    expect(rows({})).toEqual([['B', 5, 4]])
  })

  it('an archived subdeck listed with Show archived shows its cards and 0 due', () => {
    expect(rows({ archive: ['b'], showArchived: true })).toEqual([['B', 5, 0]])
    expect(rows({ archive: ['b'] })).toEqual([])
  })
})

describe('deck limits', () => {
  const defaults = { newPerDay: 30, reviewsPerDay: 300 }
  it("gives each limit the deck's override or the default, with where it comes from", () => {
    expect(deckLimits({ new_per_day: 10, reviews_per_day: null }, defaults)).toEqual({
      new: { value: 10, source: 'custom' },
      review: { value: 300, source: 'default' }
    })
    expect(deckLimits({ new_per_day: 0, reviews_per_day: 50 }, defaults)).toEqual({
      new: { value: 0, source: 'custom' },
      review: { value: 50, source: 'custom' }
    })
  })

  it('shows a header line only when the deck has an override', () => {
    expect(limitsLine({ new_per_day: null, reviews_per_day: null }, defaults)).toBeNull()
    expect(limitsLine({ new_per_day: 10, reviews_per_day: null }, defaults)).toBe('Limits: 10 new (custom) · 300 reviews (default)')
    expect(limitsLine({ new_per_day: null, reviews_per_day: 1 }, defaults)).toBe('Limits: 30 new (default) · 1 review (custom)')
  })
})
