import { describe, expect, it } from 'vitest'
import type { Card, Deck } from '@shared/types'
import { ancestorIds, commonAncestor, currentDeck, expandTo, importedInto, navRows, subtreeCounts, toggleExpanded } from './deckNav'
import { EMPTY_FILTERS, filterCards, visibleCards } from './libraryFilter'

const deck = (id: string, name: string, parent_id: string | null = null, state: Deck['state'] = 'active', effective_state = state): Deck =>
  ({ id, name, parent_id, created_at: '', state, effective_state }) as Deck
const card = (id: string, deck_id: string): Card => ({ id, deck_id, question: id, answer: '', status: 'ready' }) as Card
const names = (rows: { deck: Deck; depth: number }[]) => rows.map((r) => `${'-'.repeat(r.depth)}${r.deck.name}`)

// A > B, C at the top level.
const decks = [deck('c', 'C'), deck('b', 'B', 'a'), deck('a', 'A')]
const cards = [card('a1', 'a'), card('a2', 'a'), card('b1', 'b'), card('b2', 'b'), card('b3', 'b'), card('c1', 'c')]

describe('navRows', () => {
  it('lists top-level decks collapsed, A expandable and C not', () => {
    const rows = navRows(decks, [], false)
    expect(names(rows)).toEqual(['A', 'C'])
    expect(rows.map((r) => [r.hasChildren, r.expanded])).toEqual([
      [true, false],
      [false, false]
    ])
  })

  it('an expanded deck lists its subdecks indented, in tree order', () => {
    const rows = navRows(decks, ['a'], false)
    expect(names(rows)).toEqual(['A', '-B', 'C'])
    expect(rows[0].expanded).toBe(true)
    expect(rows[1].path).toBe('A / B')
  })

  it('collapsing hides every deck below, at any depth, and keeps expansion of the hidden ones for later', () => {
    const deep = [...decks, deck('d', 'D', 'b')]
    expect(names(navRows(deep, ['a', 'b'], false))).toEqual(['A', '-B', '--D', 'C'])
    expect(names(navRows(deep, ['b'], false))).toEqual(['A', 'C'])
  })

  it('archived decks are listed only with Show archived; a parent with only archived subdecks is not expandable', () => {
    const arch = [deck('a', 'A'), deck('b', 'B', 'a', 'archived'), deck('c', 'C')]
    const off = navRows(arch, ['a'], false)
    expect(names(off)).toEqual(['A', 'C'])
    expect(off[0].hasChildren).toBe(false)
    expect(names(navRows(arch, ['a'], true))).toEqual(['A', '-B', 'C'])
  })
})

describe('expand and collapse', () => {
  it('toggles a deck', () => {
    expect(toggleExpanded([], 'a')).toEqual(['a'])
    expect(toggleExpanded(['a', 'b'], 'a')).toEqual(['b'])
  })
  it('expandTo opens every ancestor so the deck is listed', () => {
    const deep = [...decks, deck('d', 'D', 'b')]
    expect(ancestorIds(deep, 'd')).toEqual(['b', 'a'])
    expect(expandTo(deep, [], 'd')).toEqual(['a', 'b'])
    expect(expandTo(deep, ['a'], 'd')).toEqual(['a', 'b'])
    expect(expandTo(deep, ['c'], 'a')).toEqual(['c'])
    expect(expandTo(deep, ['c'], 'a', { includeSelf: true })).toEqual(['c', 'a'])
    expect(names(navRows(deep, expandTo(deep, [], 'd'), false))).toEqual(['A', '-B', '--D', 'C'])
  })
  it('ancestorIds stops on a cycle', () => expect(ancestorIds([deck('x', 'X', 'y'), deck('y', 'Y', 'x')], 'x')).toEqual(['y']))
})

describe('selection', () => {
  it('All decks shows every active card; A shows A and B only', () => {
    expect(filterCards(cards, EMPTY_FILTERS, decks).map((c) => c.id)).toEqual(['a1', 'a2', 'b1', 'b2', 'b3', 'c1'])
    expect(filterCards(cards, { ...EMPTY_FILTERS, deckId: 'a' }, decks).map((c) => c.id)).toEqual(['a1', 'a2', 'b1', 'b2', 'b3'])
  })

  it('counts each entry’s own and subdeck cards', () => {
    const n = subtreeCounts(cards, decks)
    expect([n.get('a'), n.get('b'), n.get('c')]).toEqual([5, 3, 1])
  })

  it('counts follow Show archived when given the visible cards', () => {
    const arch = [deck('a', 'A'), deck('b', 'B', 'a', 'archived'), deck('c', 'C')]
    expect(subtreeCounts(visibleCards(cards, arch, false), arch).get('a')).toBe(2)
    expect(subtreeCounts(visibleCards(cards, arch, true), arch).get('a')).toBe(5)
  })

  it('currentDeck: null and missing decks mean All decks', () => {
    expect(currentDeck(decks, null, false)).toBeNull()
    expect(currentDeck(decks, 'gone', false)).toBeNull()
    expect(currentDeck(decks, 'b', false)).toBe('b')
  })

  it('currentDeck: an archived deck while archived decks are hidden falls back to its nearest listed ancestor', () => {
    const arch = [deck('bio', 'Biology'), deck('old', 'Old', 'bio', 'archived'), deck('older', 'Older', 'old', 'active', 'archived'), deck('p', 'Physics', null, 'archived')]
    expect(currentDeck(arch, 'older', true)).toBe('older')
    expect(currentDeck(arch, 'older', false)).toBe('bio')
    expect(currentDeck(arch, 'p', false)).toBeNull()
  })
})

describe('after an import', () => {
  const lib = [...decks, deck('bio', 'Biology'), deck('cells', 'Cells', 'bio'), deck('genes', 'Genes', 'bio')]
  it('B and C share no deck: All decks', () => expect(commonAncestor(lib, ['b', 'c'])).toBeNull())
  it('sibling subdecks: their parent', () => expect(commonAncestor(lib, ['cells', 'genes'])).toBe('bio'))
  it('one deck: that deck', () => expect(commonAncestor(lib, ['cells'])).toBe('cells'))
  it('sibling subdecks: their parent is expanded so both are listed', () => {
    const target = commonAncestor(lib, ['cells', 'genes'])!
    const expanded = expandTo(lib, [], target, { includeSelf: true })
    expect(expanded).toEqual(['bio'])
    expect(names(navRows(lib, expanded, false))).toEqual(['A', 'Biology', '-Cells', '-Genes', 'C'])
  })
  it('one subdeck: its parent is expanded and the deck itself, without subdecks, is not', () =>
    expect(expandTo(lib, [], 'cells', { includeSelf: true })).toEqual(['bio']))
  it('a deck and its subdeck: the deck', () => expect(commonAncestor(lib, ['cells', 'bio'])).toBe('bio'))
  it('nothing or unknown decks: All decks', () => {
    expect(commonAncestor(lib, [])).toBeNull()
    expect(commonAncestor(lib, ['cells', 'gone'])).toBeNull()
  })
  it('the flash names the decks by path in tree order', () => {
    expect(importedInto(['c', 'b'], lib)).toBe(' into A / B, C')
    expect(importedInto([], lib)).toBe('')
    const deep = [deck('1', 'P'), deck('2', 'Q', '1'), deck('3', 'R', '2'), deck('4', 'S', '3')]
    expect(importedInto(['4'], deep)).toBe(' into … / Q / R / S')
  })
})
