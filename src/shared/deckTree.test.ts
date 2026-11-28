import { describe, expect, it } from 'vitest'
import { canCreateTopLevel, deckOptions, deckPaths, deckTree, descendantIds, matchesDeck, normaliseDeckQuery, shortPath, subdeckDeleteNote } from './deckTree'
import type { Deck } from './types'

const deck = (id: string, name: string, parent_id: string | null = null): Deck => ({ id, name, parent_id, created_at: '', state: 'active', effective_state: 'active', new_per_day: null, reviews_per_day: null, desired_retention: null, exam_date: null })

describe('deckTree', () => {
  it('puts subdecks right after their parent, indented, siblings by name ignoring case', () => {
    const decks = [deck('c', 'c'), deck('b', 'B', 'a'), deck('a', 'A'), deck('d', 'a2', 'a'), deck('e', 'E', 'b')]
    expect(deckTree(decks).map((r) => [r.deck.id, r.depth, r.path])).toEqual([
      ['a', 0, 'A'],
      ['d', 1, 'A / a2'],
      ['b', 1, 'A / B'],
      ['e', 2, 'A / B / E'],
      ['c', 0, 'c']
    ])
  })

  it('treats decks with a missing parent or on a cycle as top-level', () => {
    const decks = [deck('x', 'X', 'gone'), deck('p', 'P', 'q'), deck('q', 'Q', 'p'), deck('s', 'S', 's')]
    const rows = deckTree(decks)
    expect(rows).toHaveLength(4)
    expect(rows.find((r) => r.deck.id === 'x')).toMatchObject({ depth: 0, path: 'X' })
    expect(rows.find((r) => r.deck.id === 's')).toMatchObject({ depth: 0, path: 'S' })
    expect(new Set(rows.map((r) => r.deck.id))).toEqual(new Set(['x', 'p', 'q', 's']))
  })

  it('deckPaths maps every id to its full path', () => {
    const paths = deckPaths([deck('a', 'Solar System'), deck('b', 'Planets', 'a')])
    expect(paths.get('b')).toBe('Solar System / Planets')
    expect(paths.get('a')).toBe('Solar System')
  })
})

describe('descendantIds', () => {
  it('includes the deck and all its subdecks only', () => {
    const decks = [deck('a', 'A'), deck('b', 'B', 'a'), deck('c', 'C', 'b'), deck('z', 'Z')]
    expect(descendantIds(decks, 'a')).toEqual(new Set(['a', 'b', 'c']))
    expect(descendantIds(decks, 'b')).toEqual(new Set(['b', 'c']))
    expect(descendantIds(decks, 'z')).toEqual(new Set(['z']))
  })
})

describe('matchesDeck', () => {
  const rows = deckTree([deck('a', 'A'), deck('b', 'B', 'a'), deck('bio', 'Biology'), deck('cells', 'Cells', 'bio')])
  const find = (q: string) => rows.filter((r) => matchesDeck(r, q)).map((r) => r.path)

  it('finds a subdeck by its name or its full path, shown as the path', () => {
    expect(find('a / b')).toEqual(['A / B'])
    expect(find('b')).toEqual(['A / B', 'Biology'])
    expect(find('A/B')).toEqual(['A / B'])
  })

  it('without "/" matches deck names only, ignoring case; an empty query matches everything', () => {
    expect(find('BIO')).toEqual(['Biology'])
    expect(find('biology/')).toEqual(['Biology / Cells'])
    expect(find('  ')).toHaveLength(4)
  })

  it('normalises spaces around slashes', () => {
    expect(normaliseDeckQuery('  A  /B ')).toBe('a / b')
  })
})

describe('deckOptions', () => {
  const rows = deckTree([deck('c', 'C'), deck('b', 'B', 'a'), deck('a', 'A')])

  it('browsing shows the indented tree by name, in arrow-key order', () => {
    expect(deckOptions(rows, '').map((o) => [o.label, o.indent])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 0]
    ])
    // Down arrow once from the first row highlights B, the subdeck under A.
    expect(deckOptions(rows, '')[1].deck.id).toBe('b')
  })

  it('searching lists matches flat, labelled by full path', () => {
    expect(deckOptions(rows, 'b').map((o) => [o.label, o.indent])).toEqual([['A / B', 0]])
    expect(deckOptions(rows, 'a / b').map((o) => o.label)).toEqual(['A / B'])
  })

  it('matches a deep deck by its full path but labels it by its last 3 levels', () => {
    const deep = deckTree([deck('a', 'A'), deck('b', 'B', 'a'), deck('c', 'C', 'b'), deck('d', 'D', 'c')])
    const found = deckOptions(deep, 'a / b / c').find((o) => o.deck.id === 'd')
    expect(found?.label).toBe('… / B / C / D')
    expect(found?.path).toBe('A / B / C / D')
    expect(deckOptions(deep, 'a / b / c / d').map((o) => o.label)).toEqual(['… / B / C / D'])
  })

  it('drops excluded decks', () => {
    expect(deckOptions(rows, '', new Set(['a', 'b'])).map((o) => o.label)).toEqual(['C'])
  })
})

describe('shortPath', () => {
  it('keeps the last 3 levels of a deeper path behind an ellipsis', () => {
    expect(shortPath('A / B / C / D')).toBe('… / B / C / D')
    expect(shortPath('A / B / C / D / E / F')).toBe('… / D / E / F')
  })
  it('leaves paths of 3 levels or fewer unchanged', () => {
    expect(shortPath('A / B / C')).toBe('A / B / C')
    expect(shortPath('A / B')).toBe('A / B')
    expect(shortPath('A')).toBe('A')
    expect(shortPath('')).toBe('')
  })
  it('does not split names that contain an unspaced slash', () => {
    expect(shortPath('A/B / C / D')).toBe('A/B / C / D')
  })
  it('takes another level count', () => {
    expect(shortPath('A / B / C', 2)).toBe('… / B / C')
  })
})

describe('canCreateTopLevel', () => {
  const rows = deckTree([deck('s', 'Solar System'), deck('p', 'Planets', 's'), deck('bio', 'Biology')])

  it('is hidden for blank text, a top-level name or a full path, ignoring case', () => {
    expect(canCreateTopLevel(rows, '  ')).toBe(false)
    expect(canCreateTopLevel(rows, ' biology ')).toBe(false)
    expect(canCreateTopLevel(rows, 'solar system/planets')).toBe(false)
  })

  it('is offered for a new name, including one only used by a subdeck', () => {
    expect(canCreateTopLevel(rows, 'Organic chem')).toBe(true)
    expect(canCreateTopLevel(rows, 'planets')).toBe(true)
  })
})

describe('subdeckDeleteNote', () => {
  it('says how many subdecks move up a level or are deleted, depending on the choice', () => {
    expect(subdeckDeleteNote(2, null)).toBe(
      'With “Move”, its 2 subdecks move up a level (to the top level); with “Delete”, they are deleted with all their cards.'
    )
    expect(subdeckDeleteNote(1, 'Space / Solar System')).toBe(
      'With “Move”, its 1 subdeck moves up a level (into “Space / Solar System”); with “Delete”, it is deleted with all its cards.'
    )
  })

  it('says how many of the subdecks are archived, when any are', () => {
    expect(subdeckDeleteNote(3, null, 2)).toBe(
      'With “Move”, its 3 subdecks, including 2 archived subdecks, move up a level (to the top level); with “Delete”, they are deleted with all their cards.'
    )
    expect(subdeckDeleteNote(1, null, 1)).toBe(
      'With “Move”, its 1 subdeck, including 1 archived subdeck, moves up a level (to the top level); with “Delete”, it is deleted with all its cards.'
    )
    expect(subdeckDeleteNote(2, null, 0)).not.toContain('archived')
  })
})
