import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import { EMPTY_FILTERS } from './libraryFilter'
import { filtersKey, movedMessage, moveExclude, NO_SELECTION, selectAllState, selectedShown, toggleAllShown, toggleId } from './librarySelection'

const card = (id: string, deck_id: string) => ({ id, deck_id }) as Card
const shown = ['a', 'b', 'c', 'd']

describe('library selection', () => {
  it('toggles one card on and off without changing the original', () => {
    const one = toggleId(NO_SELECTION, 'a')
    expect([...one]).toEqual(['a'])
    expect([...toggleId(one, 'a')]).toEqual([])
    expect(NO_SELECTION.size).toBe(0)
  })

  it('select-all selects every shown card, then clears them', () => {
    const all = toggleAllShown(NO_SELECTION, shown)
    expect(selectedShown(all, shown)).toEqual(shown)
    expect(selectAllState(all, shown)).toBe('all')
    expect(toggleAllShown(all, shown).size).toBe(0)
  })

  it('select-all from a partial selection selects all shown', () => {
    const some = toggleId(NO_SELECTION, 'b')
    expect(selectAllState(some, shown)).toBe('some')
    expect(selectedShown(toggleAllShown(some, shown), shown)).toEqual(shown)
  })

  it('counts only shown cards, so hidden or deleted ids never count', () => {
    const sel = new Set(['a', 'gone'])
    expect(selectedShown(sel, shown)).toEqual(['a'])
    expect(selectAllState(new Set(['gone']), shown)).toBe('none')
    expect(selectAllState(NO_SELECTION, [])).toBe('none')
  })

  it('the filters key changes with any filter but not with deck order', () => {
    const base = filtersKey(EMPTY_FILTERS)
    expect(filtersKey({ ...EMPTY_FILTERS, q: 'enzyme' })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, attentionOnly: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, showArchived: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, deckIds: ['bio'] })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, deckIds: ['bio', 'chem'] })).toBe(filtersKey({ ...EMPTY_FILTERS, deckIds: ['chem', 'bio'] }))
    expect(filtersKey({ ...EMPTY_FILTERS })).toBe(base)
  })

  it('names the count and the deck path in the flash', () => {
    expect(movedMessage(4, 'Biology')).toBe('Moved 4 cards to Biology')
    expect(movedMessage(1, 'Biology / Cells')).toBe('Moved 1 card to Biology / Cells')
    expect(movedMessage(2, 'A / B / C / D')).toBe('Moved 2 cards to … / B / C / D')
  })

  it('leaves out the deck when every selected card is already in it', () => {
    const cards = [card('a', 'bio'), card('b', 'bio'), card('c', 'chem')]
    expect(moveExclude(cards, ['a', 'b'])).toEqual(['bio'])
    expect(moveExclude(cards, ['a', 'c'])).toEqual([])
    expect(moveExclude(cards, [])).toEqual([])
  })
})
