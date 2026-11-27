import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import { EMPTY_FILTERS } from './libraryFilter'
import { bulkMessage, filtersKey, taggedMessage, movedMessage, moveExclude, NO_SELECTION, selectAllState, selectedShown, toggleAllShown, toggleId } from './librarySelection'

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

  it('select-all in one section keeps the other section\'s selection; clearing it leaves that selection too', () => {
    const own = ['o1', 'o2']
    const sub = ['s1', 's2', 's3']
    const both = [...own, ...sub]
    // Tick "In this deck"'s header checkbox, then one "In subdecks" row.
    const sel = toggleId(toggleAllShown(NO_SELECTION, own), 's2')
    expect(selectedShown(sel, both)).toEqual(['o1', 'o2', 's2'])
    expect(selectAllState(sel, own)).toBe('all')
    expect(selectAllState(sel, sub)).toBe('some')
    // Select all of "In subdecks": "In this deck" stays selected.
    const all = toggleAllShown(sel, sub)
    expect(selectedShown(all, both)).toEqual(both)
    // Clear "In this deck" only.
    expect(selectedShown(toggleAllShown(all, own), both)).toEqual(sub)
  })

  it('counts only shown cards, so hidden or deleted ids never count', () => {
    const sel = new Set(['a', 'gone'])
    expect(selectedShown(sel, shown)).toEqual(['a'])
    expect(selectAllState(new Set(['gone']), shown)).toBe('none')
    expect(selectAllState(NO_SELECTION, [])).toBe('none')
  })

  it('the filters key changes with any filter, the current deck included', () => {
    const base = filtersKey(EMPTY_FILTERS)
    expect(filtersKey({ ...EMPTY_FILTERS, q: 'enzyme' })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, attentionOnly: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, showArchived: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, suspendedOnly: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, leechOnly: true })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, tag: 'formula' })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, tag: 'formula' })).not.toBe(filtersKey({ ...EMPTY_FILTERS, tag: 'exam' }))
    expect(filtersKey({ ...EMPTY_FILTERS, deckId: 'bio' })).not.toBe(base)
    expect(filtersKey({ ...EMPTY_FILTERS, deckId: 'bio' })).not.toBe(filtersKey({ ...EMPTY_FILTERS, deckId: 'chem' }))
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

describe('bulkMessage', () => {
  it('names the action and count', () => {
    expect(bulkMessage('suspend', 12)).toBe('Suspended 12 cards')
    expect(bulkMessage('unsuspend', 1)).toBe('Unsuspended 1 card')
    expect(bulkMessage('bury', 3)).toBe('Buried 3 cards until tomorrow')
  })
})

describe('taggedMessage', () => {
  it('names the tags and counts the cards', () => {
    expect(taggedMessage('add', ['exam-2'], 3)).toBe('Added “exam-2” to 3 cards')
    expect(taggedMessage('remove', ['a', 'b'], 1)).toBe('Removed “a”, “b” from 1 card')
  })

  it('counts the cards that changed, not those selected, and says when none did', () => {
    expect(taggedMessage('remove', ['old'], 2, 5)).toBe('Removed “old” from 2 cards')
    expect(taggedMessage('add', ['x'], 0, 3)).toBe('All 3 cards already have “x”')
    expect(taggedMessage('add', ['x'], 0, 1)).toBe('The card already has “x”')
    expect(taggedMessage('remove', ['x'], 0, 3)).toBe('None of the 3 cards had “x”')
    expect(taggedMessage('remove', ['x'], 0, 1)).toBe('The card didn’t have “x”')
  })
})
