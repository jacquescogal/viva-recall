import { describe, expect, it } from 'vitest'
import type { Card, CardSearchHit, Deck } from '@shared/types'
import {
  ancestorIds,
  commonAncestor,
  currentDeck,
  enterTarget,
  expandTo,
  groupCardHits,
  importedInto,
  moveHighlight,
  nameHighlight,
  navRows,
  searchRows,
  selectFromSearch,
  subtreeCounts,
  textSnippet,
  toggleExpanded,
  treeKey
} from './deckNav'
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

describe('deck search in the panel', () => {
  // A > B > Planets, C at the top level.
  const lib = [...decks, deck('p', 'Planets', 'b')]

  it("'plan' lists Planets with its ancestors A and B expanded, and not C", () => {
    const rows = searchRows(lib, 'plan', false)
    expect(names(rows)).toEqual(['A', '-B', '--Planets'])
    expect(rows.map((r) => [r.expanded, r.match])).toEqual([
      [true, false],
      [true, false],
      [false, true]
    ])
  })

  it("'a / b' matches B by full path and lists its ancestor A", () => {
    const rows = searchRows(decks, 'a / b', false)
    expect(names(rows)).toEqual(['A', '-B'])
    expect(rows.map((r) => r.match)).toEqual([false, true])
    expect(names(searchRows(decks, 'A/B', false))).toEqual(['A', '-B'])
    // Planets' path "A / B / Planets" contains "a / b" too, as in the deck picker.
    expect(searchRows(lib, 'a / b', false).map((r) => r.match)).toEqual([false, true, true])
  })

  it('a name query matches names only, not every subdeck of a matching deck', () => {
    const rows = searchRows(lib, 'a', false)
    expect(names(rows)).toEqual(['A', '-B', '--Planets'])
    expect(rows.map((r) => r.match)).toEqual([true, false, true])
  })

  it("no deck matches 'zzz'", () => expect(searchRows(lib, 'zzz', false)).toEqual([]))

  it('hidden archived decks are not searched', () => {
    const arch = [deck('a', 'A'), deck('b', 'Bplan', 'a', 'archived'), deck('c', 'C')]
    expect(searchRows(arch, 'plan', false)).toEqual([])
    expect(names(searchRows(arch, 'plan', true))).toEqual(['A', '-Bplan'])
  })

  it('search results do not depend on the remembered expansion, which still lists the tree as before', () => {
    expect(names(searchRows(lib, 'plan', false))).toEqual(['A', '-B', '--Planets'])
    expect(names(navRows(lib, [], false))).toEqual(['A', 'C'])
    expect(names(navRows(lib, ['a'], false))).toEqual(['A', '-B', 'C'])
  })

  it('selecting Planets from the results expands its ancestors so it is listed after clearing; others keep their state', () => {
    const withD = [...lib, deck('d', 'D', 'c'), deck('e', 'E'), deck('f', 'F', 'e')]
    const expanded = selectFromSearch(withD, ['e'], 'p', true)
    expect(expanded).toEqual(['e', 'a', 'b'])
    expect(names(navRows(withD, expanded, false))).toEqual(['A', '-B', '--Planets', 'C', 'E', '-F'])
  })

  it('selecting without a search, or All decks, leaves the expansion alone', () => {
    expect(selectFromSearch(lib, ['c'], 'p', false)).toEqual(['c'])
    expect(selectFromSearch(lib, ['c'], null, true)).toEqual(['c'])
  })

  it('Down then Enter selects the first match', () => {
    const rows = searchRows(lib, 'plan', false)
    const hi = moveHighlight(rows, null, 1)
    expect(hi).toBe('p')
    expect(enterTarget(rows, hi)).toBe('p')
  })

  it('arrows move through matches only and stop at the ends', () => {
    const rows = searchRows(lib, 'a', false) // matches A and Planets
    expect(moveHighlight(rows, 'a', 1)).toBe('p')
    expect(moveHighlight(rows, 'p', 1)).toBe('p')
    expect(moveHighlight(rows, 'p', -1)).toBe('a')
    expect(moveHighlight(rows, 'a', -1)).toBe('a')
    expect(moveHighlight(rows, null, -1)).toBe('p')
    expect(moveHighlight(rows, 'b', 1)).toBe('a')
    expect(moveHighlight([], null, 1)).toBeNull()
  })

  it('Enter with no (or a stale) highlight selects the first match, or nothing', () => {
    const rows = searchRows(lib, 'a', false)
    expect(enterTarget(rows, null)).toBe('a')
    expect(enterTarget(rows, 'gone')).toBe('a')
    expect(enterTarget([], null)).toBeNull()
  })

  it('highlights the matched part of a name; path queries highlight the whole name', () => {
    expect(nameHighlight('Planets', 'plan')).toEqual(['', 'Plan', 'ets'])
    expect(nameHighlight('Solar planets', ' PLAN ')).toEqual(['Solar ', 'plan', 'ets'])
    expect(nameHighlight('B', 'a / b')).toEqual(['', 'B', ''])
    // "İ" lower-cases to two characters, so the index found in the lower-cased name is off: highlight the whole name.
    expect(nameHighlight('İstanbul', 'stan')).toEqual(['', 'İstanbul', ''])
  })
})

describe('groupCardHits', () => {
  const hit = (id: string, deck_id: string): CardSearchHit =>
    ({ id, deck_id, kind: 'free', question: id, answer: '', in_question: true, in_answer: false, option: null, lapses: 0 })

  it('groups hits under their decks in tree order, keeping hit order, and drops unknown decks', () => {
    const groups = groupCardHits([hit('c1', 'c'), hit('b1', 'b'), hit('x1', 'gone'), hit('c2', 'c'), hit('a1', 'a')], decks)
    expect(groups.map((g) => [g.path, g.hits.map((h) => h.id)])).toEqual([
      ['A', ['a1']],
      ['A / B', ['b1']],
      ['C', ['c1', 'c2']]
    ])
  })

  it('is empty for no hits', () => {
    expect(groupCardHits([], decks)).toEqual([])
  })
})

describe('textSnippet', () => {
  it('shows a short text whole, split around the first match, ignoring case', () => {
    expect(textSnippet('Powerhouse of the Cell?', 'cell')).toEqual(['Powerhouse of the ', 'Cell', '?'])
    expect(textSnippet('The Cell', 'cell')).toEqual(['The ', 'Cell', ''])
    expect(textSnippet('100% sure', ' 0% ')).toEqual(['10', '0%', ' sure'])
  })

  it('starts at the beginning when the match ends within what two lines can show', () => {
    const question = 'Which molecule carries amino acids to the ribosome?'
    expect(textSnippet(question, 'ribosome')).toEqual(['Which molecule carries amino acids to the ', 'ribosome', '?'])
    // The same match one character past the two-line budget gets a lead instead.
    expect(textSnippet(`x${question}`, 'ribosome', 40, 80, question.length - 1)[0].startsWith('…')).toBe(true)
  })

  it('keeps a word-aligned lead of about 40 characters when the match is late in a long question', () => {
    const question = 'In the standard model of particle physics, which boson gives the other particles their mass and why is it so hard to find?'
    const [before, hit, after] = textSnippet(question, 'PARTICLES')
    expect(hit).toBe('particles')
    expect(before).toBe('…physics, which boson gives the other ')
    expect(before.length).toBeGreaterThanOrEqual(30)
    expect(before.length).toBeLessThanOrEqual(42)
    expect(after).toBe(' their mass and why is it so hard to find?')
  })

  it('shortens the lead for a long match so both fit two lines', () => {
    const text = `${'word '.repeat(20)}a rather long matching phrase here`
    const [before] = textSnippet(text, 'a rather long matching phrase')
    expect(before.length).toBeLessThanOrEqual(1 + 52 - 1 - 'a rather long matching phrase'.length)
    expect(before.length).toBeGreaterThanOrEqual(10)
    // A match that leaves under 10 characters of room starts right after "…".
    expect(textSnippet(text, `${'word '.repeat(2)}a rather long matching phrase here`)[0]).toBe('…')
  })

  it('keeps the whole highlight of a 45+ character query within two lines when it matches late', () => {
    const question =
      'In the history of early modern European science, which astronomer first argued that the planets move in elliptical orbits around the sun, and why?'
    for (const query of [
      'the planets move in elliptical orbits around the',
      'argued that the planets move in elliptical orbits',
      'that the planets move in elliptical orbits around the sun'
    ]) {
      expect(query.length).toBeGreaterThanOrEqual(45)
      const [before, hit, after] = textSnippet(question, query)
      expect(hit).toBe(query)
      expect(before).toBe('…')
      if (query.length <= 51) expect(before.length + hit.length).toBeLessThanOrEqual(52)
      expect(question.endsWith(after)).toBe(true)
    }
    // Just short of nearly filling the budget, the 10+ character lead stays and the highlight still fits.
    const [before, hit] = textSnippet(question, 'move in elliptical orbits around the')
    expect(before.length).toBeGreaterThanOrEqual(10)
    expect(before.length + hit.length).toBeLessThanOrEqual(52)
  })

  it('shows a 45+ character match at the start of the text from the beginning', () => {
    const text = `Explain the difference between mitosis and meiosis in eukaryotic cells, with examples.`
    const query = 'Explain the difference between mitosis and meiosis in eukaryotic'
    expect(textSnippet(text, query)).toEqual(['', query, ' cells, with examples.'])
  })

  it('clips long text around the match and flattens line breaks', () => {
    const text = `${'a'.repeat(50)} needle\n${'b'.repeat(50)}`
    const [before, hit, after] = textSnippet(text, 'needle', 10, 10)
    expect(hit).toBe('needle')
    expect(before).toBe(`…${'a'.repeat(9)} `)
    expect(after).toBe(` ${'b'.repeat(9)}…`)
  })

  it('never splits an emoji at a cut', () => {
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    // "🧪" is two UTF-16 units; place one across each cut point.
    for (let pad = 0; pad < 4; pad++) {
      const text = `${'x'.repeat(pad)}🧪🧪🧪🧪🧪🧪 match ${'🧪'.repeat(30)}`
      const parts = textSnippet(text, 'match', 10, 10, 10)
      expect(parts[1]).toBe('match')
      for (const p of parts) expect(p).not.toMatch(lone)
    }
    for (let n = 9; n < 12; n++) expect(textSnippet('a'.repeat(n) + '🧪'.repeat(10), 'zzz', 5, 5, 5)[0]).not.toMatch(lone)
  })

  it('collapses whitespace in the query like in the text', () => {
    expect(textSnippet('Powerhouse of\nthe  cell', 'of   the')).toEqual(['Powerhouse ', 'of the', ' cell'])
    expect(textSnippet('a  b', 'a b')).toEqual(['', 'a b', ''])
  })

  it('returns the start of the text when the query is not in it', () => {
    expect(textSnippet('Short', 'zzz')).toEqual(['Short', '', ''])
    expect(textSnippet('x'.repeat(30), 'zzz', 5, 5, 5)).toEqual([`${'x'.repeat(10)}…`, '', ''])
  })
})

describe('treeKey (deck tree keys)', () => {
  // A > B > D, C; A and B expanded.
  const deep = [...decks, deck('d', 'D', 'b')]
  const open = navRows(deep, ['a', 'b'], false)
  const shut = navRows(deep, [], false)

  it('↓/↑ move through All decks and the listed decks, stopping at the ends; Home/End jump', () => {
    expect(treeKey(shut, null, 'ArrowDown', false)).toEqual({ focus: 'a' })
    expect(treeKey(shut, 'a', 'ArrowDown', false)).toEqual({ focus: 'c' })
    expect(treeKey(shut, 'c', 'ArrowDown', false)).toBeNull()
    expect(treeKey(shut, 'a', 'ArrowUp', false)).toEqual({ focus: null })
    expect(treeKey(shut, null, 'ArrowUp', false)).toBeNull()
    expect(treeKey(open, 'b', 'Home', false)).toEqual({ focus: null })
    expect(treeKey(open, null, 'End', false)).toEqual({ focus: 'c' })
  })

  it('→ expands a collapsed deck, then moves to its first subdeck; does nothing on a deck without subdecks', () => {
    expect(treeKey(shut, 'a', 'ArrowRight', false)).toEqual({ toggle: 'a' })
    expect(treeKey(open, 'a', 'ArrowRight', false)).toEqual({ focus: 'b' })
    expect(treeKey(open, 'd', 'ArrowRight', false)).toBeNull()
    expect(treeKey(open, null, 'ArrowRight', false)).toBeNull()
  })

  it('← collapses an expanded deck, else moves to its parent; a top-level deck and All decks stay put', () => {
    expect(treeKey(open, 'b', 'ArrowLeft', false)).toEqual({ toggle: 'b' })
    expect(treeKey(open, 'd', 'ArrowLeft', false)).toEqual({ focus: 'b' })
    expect(treeKey(shut, 'a', 'ArrowLeft', false)).toBeNull()
    expect(treeKey(open, 'c', 'ArrowLeft', false)).toBeNull()
    expect(treeKey(open, null, 'ArrowLeft', false)).toBeNull()
  })

  it('while searching, → and ← only move: results never toggle', () => {
    const rows = searchRows(deep, 'd', false)
    expect(names(rows)).toEqual(['A', '-B', '--D'])
    expect(treeKey(rows, 'a', 'ArrowRight', true)).toEqual({ focus: 'b' })
    expect(treeKey(rows, 'b', 'ArrowLeft', true)).toEqual({ focus: 'a' })
  })

  it('Enter and Space select the entry; an entry no longer listed counts as All decks; other keys do nothing', () => {
    expect(treeKey(open, 'b', 'Enter', false)).toEqual({ select: 'b' })
    expect(treeKey(open, null, ' ', false)).toEqual({ select: null })
    expect(treeKey(shut, 'gone', 'ArrowDown', false)).toEqual({ focus: 'a' })
    expect(treeKey(open, 'a', 'x', false)).toBeNull()
  })
})
