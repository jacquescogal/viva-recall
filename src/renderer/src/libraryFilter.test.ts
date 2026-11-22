import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import { EMPTY_FILTERS, filterCards } from './libraryFilter'

const card = (id: string, deck_id: string, question: string, answer: string, status: Card['status'] = 'ready'): Card =>
  ({ id, deck_id, question, answer, status, status_reason: null, manual_marking: false, active_check_set_id: null, created_at: '', updated_at: '' }) as Card

const cards = [
  card('1', 'econ', 'Why do rate hikes slow inflation?', 'Borrowing costs rise, demand falls'),
  card('2', 'econ', 'What is GDP?', 'Total output', 'needs_attention'),
  card('3', 'bio', 'What do enzymes do?', 'Lower activation energy', 'failed')
]
const ids = (cs: Card[]) => cs.map((c) => c.id)

describe('filterCards', () => {
  it('no filters shows everything', () => expect(ids(filterCards(cards, EMPTY_FILTERS))).toEqual(['1', '2', '3']))
  it('any selected deck matches', () => expect(ids(filterCards(cards, { ...EMPTY_FILTERS, deckIds: ['bio', 'econ'] }))).toEqual(['1', '2', '3']))
  it('every term must match question or answer, ignoring case', () => {
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, q: 'RATE  demand' }))).toEqual(['1'])
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, q: 'rate enzyme' }))).toEqual([])
  })
  it('attention only keeps needs_attention and failed', () =>
    expect(ids(filterCards(cards, { ...EMPTY_FILTERS, attentionOnly: true }))).toEqual(['2', '3']))
  it('filters combine', () => expect(ids(filterCards(cards, { deckIds: ['econ'], q: '', attentionOnly: true }))).toEqual(['2']))
})
