import { describe, expect, it } from 'vitest'
import { deckPaths } from '@shared/deckTree'
import type { Card, Deck } from '@shared/types'
import { EMPTY_FILTERS, filterCards, flagged, isBuried, isSuspended, visibleCards } from './libraryFilter'

const card = (id: string, deck_id: string, question: string, answer: string, status: Card['status'] = 'ready'): Card =>
  ({ id, deck_id, question, answer, status, status_reason: null, manual_marking: false, active_check_set_id: null, created_at: '', updated_at: '' }) as Card

const cards = [
  card('1', 'econ', 'Why do rate hikes slow inflation?', 'Borrowing costs rise, demand falls'),
  card('2', 'econ', 'What is GDP?', 'Total output', 'needs_attention'),
  card('3', 'bio', 'What do enzymes do?', 'Lower activation energy', 'failed')
]
const ids = (cs: Card[]) => cs.map((c) => c.id)

describe('filterCards', () => {
  it('no filters shows everything', () => expect(ids(filterCards(cards, EMPTY_FILTERS, []))).toEqual(['1', '2', '3']))
  it('the current deck limits the cards', () => expect(ids(filterCards(cards, { ...EMPTY_FILTERS, deckId: 'econ' }, []))).toEqual(['1', '2']))
  it('every term must match question or answer, ignoring case', () => {
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, q: 'RATE  demand' }, []))).toEqual(['1'])
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, q: 'rate enzyme' }, []))).toEqual([])
  })
  it('attention only keeps needs_attention and failed', () =>
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, attentionOnly: true }, []))).toEqual(['2', '3']))
  it('filters combine', () => expect(ids(filterCards(cards, { ...EMPTY_FILTERS, deckId: 'econ', attentionOnly: true }, []))).toEqual(['2']))
})

describe('filterCards with subdecks', () => {
  const deck = (id: string, name: string, parent_id: string | null = null): Deck => ({ id, name, parent_id, created_at: '' }) as Deck
  // A > B > C, and an unrelated top-level deck X.
  const decks = [deck('a', 'A'), deck('b', 'B', 'a'), deck('c', 'C', 'b'), deck('x', 'X')]
  const nested = [
    card('a1', 'a', 'qa1', 'ans'),
    card('b1', 'b', 'qb1', 'ans'),
    card('b2', 'b', 'qb2', 'ans', 'needs_attention'),
    card('c1', 'c', 'qc1', 'ans'),
    card('x1', 'x', 'qx1', 'ans')
  ]

  it('a parent deck lists its own and every subdeck card, each row with its full path', () => {
    const shown = filterCards(nested, { ...EMPTY_FILTERS, deckId: 'a' }, decks)
    expect(ids(shown)).toEqual(['a1', 'b1', 'b2', 'c1'])
    const paths = deckPaths(decks)
    expect(shown.map((c) => paths.get(c.deck_id))).toEqual(['A', 'A / B', 'A / B', 'A / B / C'])
  })

  it('a subdeck lists only itself and below', () =>
    expect(ids(filterCards(nested, { ...EMPTY_FILTERS, deckId: 'b' }, decks))).toEqual(['b1', 'b2', 'c1']))

  it('combines with the other filters, so export of the shown cards includes subdecks', () =>
    expect(ids(filterCards(nested, { ...EMPTY_FILTERS, deckId: 'a', attentionOnly: true }, decks))).toEqual(['b2']))
})

describe('Show archived', () => {
  const deck = (id: string, name: string, state: Deck['state'], effective_state: Deck['state'], parent_id: string | null = null): Deck =>
    ({ id, name, parent_id, created_at: '', state, effective_state }) as Deck
  // Physics (archived) > Mechanics (active, inherits archived); Chemistry inactive; Biology active.
  const decks = [
    deck('phys', 'Physics', 'archived', 'archived'),
    deck('mech', 'Mechanics', 'active', 'archived', 'phys'),
    deck('chem', 'Chemistry', 'inactive', 'inactive'),
    deck('bio', 'Biology', 'active', 'active')
  ]
  const cs = [card('p1', 'phys', 'qp', 'a'), card('m1', 'mech', 'qm', 'a'), card('c1', 'chem', 'qc', 'a'), card('b1', 'bio', 'qb', 'a')]

  it('off: archived decks’ cards are hidden, inactive decks’ cards stay', () =>
    expect(ids(filterCards(cs, EMPTY_FILTERS, decks))).toEqual(['c1', 'b1']))
  it('on: every card is listed', () => expect(ids(filterCards(cs, { ...EMPTY_FILTERS, showArchived: true }, decks))).toEqual(['p1', 'm1', 'c1', 'b1']))
  it('on, with Physics selected: its own and its subdeck’s cards', () =>
    expect(ids(filterCards(cs, { ...EMPTY_FILTERS, showArchived: true, deckId: 'phys' }, decks))).toEqual(['p1', 'm1']))
  it('visibleCards ignores decks without states', () => expect(ids(visibleCards(cs, [], false))).toEqual(['p1', 'm1', 'c1', 'b1']))
})

describe('flagged', () => {
  const c = (status: Card['status'], fixing: Card['fixing'] = null) => ({ ...card('1', 'd', 'q', 'a', status), fixing }) as Card
  it('counts needs_attention and failed cards', () => {
    expect(flagged(c('needs_attention'))).toBe(true)
    expect(flagged(c('failed'))).toBe(true)
  })
  it('leaves out cards being fixed', () => {
    expect(flagged(c('needs_attention', 'fixing'))).toBe(false)
    expect(flagged(c('queued', 'regenerating'))).toBe(false)
  })
  it('leaves out cards queued or generating checks, e.g. after an import', () => {
    expect(flagged(c('queued'))).toBe(false)
    expect(flagged(c('generating'))).toBe(false)
  })
  it('attention only leaves out a fixing card', () => {
    const list = [c('needs_attention'), { ...c('needs_attention', 'fixing'), id: '2' }]
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, attentionOnly: true }, []))).toEqual(['1'])
  })
})

describe('leech cards', () => {
  const list = [
    { ...cards[0], status: 'ready', lapses: 8 },
    { ...cards[1], status: 'ready', lapses: 7 },
    { ...cards[2], status: 'needs_attention', lapses: 12 }
  ] as Card[]
  it('leeches only lists ready cards at or past the threshold (default 8)', () =>
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, leechOnly: true }, []))).toEqual(['1']))
  it('uses the threshold given', () => expect(ids(filterCards(list, { ...EMPTY_FILTERS, leechOnly: true }, [], 7))).toEqual(['1', '2']))
  it('is off by default', () => expect(ids(filterCards(list, EMPTY_FILTERS, []))).toEqual(['1', '2', '3']))
})

describe('suspended and buried cards', () => {
  const list = [
    { ...cards[0], suspended: 'user' },
    { ...cards[1], suspended: 'leech' },
    { ...cards[2], suspended: null }
  ] as Card[]
  it('suspended only lists cards suspended for any reason', () =>
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, suspendedOnly: true }, []))).toEqual(['1', '2']))
  it('combines with the other filters', () =>
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, suspendedOnly: true, attentionOnly: true }, []))).toEqual(['2']))
  it('isSuspended reads either reason', () => {
    expect(list.map(isSuspended)).toEqual([true, true, false])
  })
  it('isBuried only while the burial has not ended', () => {
    const now = Date.parse('2026-11-27T15:00:00Z')
    expect(isBuried({ buried_until: '2026-11-28T00:00:00.000Z' }, now)).toBe(true)
    expect(isBuried({ buried_until: '2026-11-27T00:00:00.000Z' }, now)).toBe(false)
    expect(isBuried({ buried_until: null }, now)).toBe(false)
  })
})

describe('tag filter', () => {
  const deck = (id: string, name: string, parent_id: string | null = null): Deck => ({ id, name, parent_id, created_at: '' }) as Deck
  // Physics > Mechanics, and Chemistry.
  const decks = [deck('phy', 'Physics'), deck('mech', 'Mechanics', 'phy'), deck('chem', 'Chemistry')]
  const tagged = (id: string, deckId: string, tags: string[]) => ({ ...card(id, deckId, `q${id}`, 'a'), tags })
  const list = [tagged('p1', 'phy', ['formula']), tagged('m1', 'mech', ['Formula', 'exam']), tagged('c1', 'chem', ['formula']), tagged('c2', 'chem', []), tagged('p2', 'phy', ['other'])]

  it('is off by default', () => expect(EMPTY_FILTERS.tag).toBeNull())
  it('lists exactly the cards carrying the tag across decks, case-insensitively', () =>
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, tag: 'formula' }, decks))).toEqual(['p1', 'm1', 'c1']))
  it('combined with a deck, narrows to its subtree', () =>
    expect(ids(filterCards(list, { ...EMPTY_FILTERS, tag: 'FORMULA', deckId: 'phy' }, decks))).toEqual(['p1', 'm1']))
  it('combines with the search', () => expect(ids(filterCards(list, { ...EMPTY_FILTERS, tag: 'formula', q: 'qc1' }, decks))).toEqual(['c1']))
})
