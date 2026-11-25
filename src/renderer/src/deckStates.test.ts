import { describe, expect, it } from 'vitest'
import type { Deck } from '@shared/types'
import { archivedNote, archivedPaths, badgeText, pickerMark, stateBadge, stateControl } from './deckStates'

const deck = (id: string, name: string, state: Deck['state'], effective_state: Deck['state'], parent_id: string | null = null): Deck =>
  ({ id, name, parent_id, created_at: '', state, effective_state }) as Deck

// Physics (archived) > Mechanics (active) > Waves (inactive); Chemistry (inactive) > Organic (active); Biology active.
const decks = [
  deck('phys', 'Physics', 'archived', 'archived'),
  deck('mech', 'Mechanics', 'active', 'archived', 'phys'),
  deck('waves', 'Waves', 'inactive', 'archived', 'mech'),
  deck('chem', 'Chemistry', 'inactive', 'inactive'),
  deck('org', 'Organic', 'active', 'inactive', 'chem'),
  deck('bio', 'Biology', 'active', 'active')
]
const get = (id: string) => decks.find((d) => d.id === id)!

describe('stateBadge', () => {
  it('no badge for an active deck', () => expect(stateBadge(get('bio'), decks)).toBeNull())
  it('own state', () => {
    expect(badgeText(stateBadge(get('phys'), decks)!)).toBe('Archived')
    expect(badgeText(stateBadge(get('chem'), decks)!)).toBe('Inactive')
  })
  it('inherited state names the nearest ancestor causing it, by path', () => {
    expect(stateBadge(get('mech'), decks)).toEqual({ state: 'archived', from: 'Physics' })
    expect(badgeText(stateBadge(get('org'), decks)!)).toBe('Inactive · from Chemistry')
    // Waves is itself inactive, but archived through Physics.
    expect(badgeText(stateBadge(get('waves'), decks)!)).toBe('Archived · from Physics')
  })
  it('shortens a deep ancestor path unless asked for the full one', () => {
    expect(badgeText({ state: 'archived', from: 'A / B / C / D' })).toBe('Archived · from … / B / C / D')
    expect(badgeText({ state: 'archived', from: 'A / B / C / D' }, true)).toBe('Archived · from A / B / C / D')
  })
})

describe('stateControl', () => {
  it('an own-archived deck offers Unarchive', () => expect(stateControl(get('phys'))).toEqual({ kind: 'unarchive' }))
  it('other decks choose between Active, Inactive and Archive', () => {
    const c = stateControl(get('mech'))
    expect(c.kind === 'choose' && c.options.map((o) => o.label)).toEqual(['Active', 'Inactive', 'Archive'])
    expect(stateControl(get('chem')).kind).toBe('choose')
  })
})

describe('pickerMark', () => {
  it('marks by effective state', () => {
    expect(pickerMark(get('bio'))).toBeNull()
    expect(pickerMark(get('chem'))).toBe('inactive')
    expect(pickerMark(get('org'))).toBe('inactive')
    expect(pickerMark(get('mech'))).toBe('archived')
  })
})

describe('archived import note', () => {
  it('lists archived decks among those that received cards', () => {
    expect(archivedPaths(['bio', 'mech', 'phys'], decks)).toEqual(['Physics / Mechanics', 'Physics'])
    expect(archivedPaths(['bio', 'gone'], decks)).toEqual([])
  })
  it('formats the flash note', () => {
    expect(archivedNote([])).toBe('')
    expect(archivedNote(['Physics'])).toBe(' · Physics is archived')
    expect(archivedNote(['Physics', 'Chemistry'])).toBe(' · Physics, Chemistry are archived')
    expect(archivedNote(['A / B / C / D'])).toBe(' · … / B / C / D is archived')
  })
})
