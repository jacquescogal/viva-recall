import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { memoryRepo } from '../testing/helpers'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

const at = '2026-01-06T00:00:00.000Z'
function dueCard(repo: Repo, deckId: string) {
  const c = repo.createCard(deckId, 'q', 'a', { status: 'ready' })
  repo.setFsrsState(c.id, { s: 1 }, '2026-01-05T00:00:00.000Z')
  return c
}

describe('deck states', () => {
  it('upgrading makes every existing deck active', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id < 7))
    db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('bio', 'Biology', 'then')").run()
    migrate(db)
    const deck = new Repo(db).getDeck('bio')!
    expect(deck.state).toBe('active')
    expect(deck.effective_state).toBe('active')
    expect(() => db.prepare("UPDATE decks SET state = 'paused' WHERE id = 'bio'").run()).toThrow(/CHECK/)
  })

  it('new decks are active; setting a state leaves subdecks’ own states alone', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    expect(a).toMatchObject({ state: 'active', effective_state: 'active' })
    expect(repo.setDeckState(a.id, 'inactive')).toMatchObject({ state: 'inactive', effective_state: 'inactive' })
    expect(repo.getDeck(b.id)).toMatchObject({ state: 'active', effective_state: 'inactive' })
    expect(() => repo.setDeckState('gone', 'archived')).toThrow(/No such deck/)
    expect(() => repo.setDeckState(a.id, 'paused' as never)).toThrow(/Unknown deck state/)
  })

  it('effective state is the strictest ancestor’s, and follows moves', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const c = repo.createDeck('C', b.id)
    const x = repo.createDeck('X')
    repo.setDeckState(a.id, 'archived')
    repo.setDeckState(b.id, 'inactive')
    expect(repo.getDeck(b.id)!.effective_state).toBe('archived')
    expect(repo.getDeck(c.id)!.effective_state).toBe('archived')
    repo.moveDeck(x.id, a.id)
    expect(repo.getDeck(x.id)).toMatchObject({ state: 'active', effective_state: 'archived' })
    repo.setDeckState(a.id, 'active')
    expect(repo.getDeck(c.id)!.effective_state).toBe('inactive')
    expect(repo.getDeck(x.id)!.effective_state).toBe('active')
  })

  it('listing omits effectively archived decks unless includeArchived', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Biology')
    const phys = repo.createDeck('Physics')
    const mech = repo.createDeck('Mechanics', phys.id)
    repo.setDeckState(phys.id, 'archived')
    expect(repo.listDecks().map((d) => d.id)).toEqual([bio.id])
    const all = repo.listDecks({ includeArchived: true })
    expect(all.map((d) => d.name)).toEqual(['Biology', 'Mechanics', 'Physics'])
    expect(all.find((d) => d.id === phys.id)).toMatchObject({ state: 'archived', effective_state: 'archived' })
    expect(all.find((d) => d.id === mech.id)).toMatchObject({ state: 'active', effective_state: 'archived' })
  })

  it('the unfiltered card list leaves out cards in archived decks; history is kept', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Biology')
    const phys = repo.createDeck('Physics')
    const mech = repo.createDeck('Mechanics', phys.id)
    const keep = dueCard(repo, bio.id)
    const hidden = dueCard(repo, mech.id)
    repo.setDeckState(repo.createDeck('Paused').id, 'inactive')
    repo.setDeckState(phys.id, 'archived')
    expect(repo.listCards().map((c) => c.id)).toEqual([keep.id])
    expect(repo.listCards(mech.id).map((c) => c.id)).toEqual([hidden.id])
    repo.setDeckState(phys.id, 'active')
    expect(repo.listCards().map((c) => c.id).sort()).toEqual([keep.id, hidden.id].sort())
    expect(repo.getFsrsState(hidden.id)!.due_at).toBe('2026-01-05T00:00:00.000Z')
  })

  it('the unfiltered card list includes archived decks’ cards when asked', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Biology')
    const phys = repo.createDeck('Physics')
    const keep = dueCard(repo, bio.id)
    const archived = dueCard(repo, repo.createDeck('Mechanics', phys.id).id)
    repo.setDeckState(phys.id, 'archived')
    expect(repo.listCards(undefined, { includeArchived: true }).map((c) => c.id).sort()).toEqual([keep.id, archived.id].sort())
    expect(repo.listCards(undefined, { includeArchived: false }).map((c) => c.id)).toEqual([keep.id])
  })

  it('a name clash with an archived deck says it is archived', () => {
    const repo = memoryRepo()
    const phys = repo.createDeck('Physics')
    const chem = repo.createDeck('Chemistry')
    repo.createDeck('Mechanics', phys.id)
    repo.setDeckState(phys.id, 'archived')
    expect(() => repo.createDeck(' physics ')).toThrow('A deck named “Physics” already exists (archived)')
    expect(() => repo.renameDeck(chem.id, 'PHYSICS')).toThrow(/“Physics” already exists \(archived\)/)
    // Inherited: Mechanics is archived through Physics.
    expect(() => repo.createDeck('mechanics', phys.id)).toThrow('A deck named “Mechanics” already exists in Physics (archived)')
    // A clash with an active deck keeps the plain message.
    expect(() => repo.createDeck('chemistry')).toThrow(/^A deck named “Chemistry” already exists$/)
  })

  it('due counts roll up only subdecks sharing the deck’s effective state; archived decks show none', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const phys = repo.createDeck('Physics')
    dueCard(repo, a.id)
    dueCard(repo, b.id)
    dueCard(repo, phys.id)
    repo.setDeckState(b.id, 'inactive')
    repo.setDeckState(phys.id, 'archived')
    expect(repo.deckStats(at)).toEqual({
      [a.id]: { cards: 2, due: 1 },
      [b.id]: { cards: 1, due: 1 },
      [phys.id]: { cards: 1, due: 0 }
    })
  })

  it('an active parent’s card total includes an archived subdeck’s cards', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    for (let i = 0; i < 3; i++) dueCard(repo, b.id)
    repo.setDeckState(b.id, 'archived')
    const stats = repo.deckStats(at)
    expect(stats[a.id]).toEqual({ cards: 3, due: 0 })
    expect(stats[b.id]).toEqual({ cards: 3, due: 0 })
  })

  it('a subdeck whose only due cards are in an archived child shows 0 due', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const b1 = repo.createDeck('B1', b.id)
    repo.createCard(b.id, 'q', 'a', { status: 'ready' })
    dueCard(repo, b1.id)
    dueCard(repo, b1.id)
    repo.setDeckState(b1.id, 'archived')
    const stats = repo.deckStats(at)
    expect(stats[b.id]).toEqual({ cards: 3, due: 0 })
    expect(stats[a.id].due).toBe(0)
    expect(stats[b1.id].due).toBe(0)
  })

  it('study selections: empty means active decks; selected decks keep same-state subdecks', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Biology')
    const chem = repo.createDeck('Chemistry')
    const org = repo.createDeck('Organic', chem.id)
    const phys = repo.createDeck('Physics')
    repo.setDeckState(chem.id, 'inactive')
    repo.setDeckState(phys.id, 'archived')
    expect(repo.studyDecks([])).toEqual([bio.id])
    expect(repo.studyDecks([chem.id]).sort()).toEqual([chem.id, org.id].sort())
    expect(repo.studyDecks([phys.id, 'gone'])).toEqual([])
  })
})
