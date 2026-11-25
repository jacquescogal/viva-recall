import { describe, expect, it } from 'vitest'
import { subdeckDeleteNote } from '@shared/deckTree'
import type { Deck } from '@shared/types'
import { navRows } from './deckNav'
import { parseDelimited } from '../../main/import/delimited'
import { buildPlan } from '../../main/import/plan'
import { afterCreate, afterDelete, afterMove, deckFacts, importDefaults, paneTitle } from './deckPane'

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

describe('paneTitle', () => {
  it('All decks, or the shortened path with the full one as tooltip', () => {
    expect(paneTitle(null)).toEqual({ text: 'All decks' })
    expect(paneTitle(deckFacts(decks, stats, 'b'))).toEqual({ text: 'A / B', title: 'A / B' })
    const deep = [deck('w', 'W'), deck('x', 'X', 'w'), deck('y', 'Y', 'x'), deck('z', 'Z', 'y')]
    expect(paneTitle(deckFacts(deep, {}, 'z'))).toEqual({ text: '… / X / Y / Z', title: 'W / X / Y / Z' })
  })

  it('a renamed deck shows its new name', () => {
    const renamed = decks.map((d) => (d.id === 'b' ? { ...d, name: 'Bee' } : d))
    expect(paneTitle(deckFacts(renamed, stats, 'b')).text).toBe('A / Bee')
    expect(names(navRows(renamed, ['a'], false))).toEqual(['A', '-Bee', 'C'])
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
    expect(paneTitle(deckFacts(after, stats, 'b')).text).toBe('C / B')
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
