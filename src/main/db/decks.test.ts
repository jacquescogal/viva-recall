import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('deck names', () => {
  it('rejects duplicates ignoring case and surrounding whitespace', () => {
    const repo = memoryRepo()
    repo.createDeck('Biology')
    expect(() => repo.createDeck(' biology ')).toThrow('A deck named “Biology” already exists')
    expect(repo.listDecks()).toHaveLength(1)
  })

  it('trims names and rejects blank ones', () => {
    const repo = memoryRepo()
    expect(repo.createDeck('  Chem  ').name).toBe('Chem')
    expect(() => repo.createDeck('   ')).toThrow(/blank/)
  })

  it('the database index enforces uniqueness even when the check is bypassed', () => {
    const repo = memoryRepo()
    repo.createDeck('Bio')
    expect(() => repo.db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('x', 'BIO ', 'now')").run()).toThrow(/UNIQUE/)
  })

  it('rename may change only the case of its own name, but not take another deck’s name', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('bio')
    const chem = repo.createDeck('Chem')
    expect(repo.renameDeck(bio.id, 'Bio').name).toBe('Bio')
    expect(() => repo.renameDeck(chem.id, 'BIO')).toThrow(/already exists/)
    expect(repo.getDeck(chem.id)!.name).toBe('Chem')
  })

  it('migration 3 renames existing duplicates, oldest keeps the name', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    db.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
    for (const m of MIGRATIONS.filter((m) => m.id < 3)) {
      db.pragma('foreign_keys = OFF')
      db.exec(m.sql!)
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?)').run(m.id, m.name, 'then')
      db.pragma('foreign_keys = ON')
    }
    const ins = db.prepare('INSERT INTO decks (id, name, created_at) VALUES (?, ?, ?)')
    ins.run('a', 'My deck', '2026-01-01')
    ins.run('b', 'my deck ', '2026-01-02')
    ins.run('c', 'My deck (2)', '2026-01-03')
    ins.run('d', 'MY DECK', '2026-01-04')
    migrate(db)
    const names = Object.fromEntries((db.prepare('SELECT id, name FROM decks').all() as { id: string; name: string }[]).map((r) => [r.id, r.name]))
    expect(names).toEqual({ a: 'My deck', b: 'my deck (2)', c: 'My deck (2) (2)', d: 'MY DECK (3)' })
    expect(() => new Repo(db).createDeck('my deck (3)')).toThrow(/already exists/)
  })
})

describe('deleting decks', () => {
  function seeded() {
    const repo = memoryRepo()
    const chem = repo.createDeck('Chemistry')
    const bio = repo.createDeck('Biology')
    const card = repo.createCard(chem.id, 'q', 'a')
    const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', fix_type: null, prompt_version: 'p', json: sampleCheckSet() })
    repo.setActiveCheckSet(card.id, cs.id)
    repo.setFsrsState(card.id, { s: 1 }, '2026-01-05T00:00:00.000Z')
    repo.addBankEntry(card.id, 'an answer', 'correct', 'appeal')
    return { repo, chem, bio, card }
  }

  it('an empty deck deletes without a mode', () => {
    const repo = memoryRepo()
    const d = repo.createDeck('Empty')
    repo.deleteDeck(d.id)
    expect(repo.getDeck(d.id)).toBeUndefined()
  })

  it('refuses a deck with cards when no mode is given', () => {
    const { repo, chem } = seeded()
    expect(() => repo.deleteDeck(chem.id)).toThrow(/has cards/)
    expect(repo.getDeck(chem.id)).toBeDefined()
  })

  it('move keeps the card, its schedule, checks and bank', () => {
    const { repo, chem, bio, card } = seeded()
    repo.deleteDeck(chem.id, { mode: 'move', to: bio.id })
    expect(repo.getDeck(chem.id)).toBeUndefined()
    expect(repo.getCard(card.id)!.deck_id).toBe(bio.id)
    expect(repo.getFsrsState(card.id)!.due_at).toBe('2026-01-05T00:00:00.000Z')
    expect(repo.activeCheckSet(card.id)).toBeDefined()
    expect(repo.listBank(card.id)).toHaveLength(1)
  })

  it('move rejects the deck itself as target', () => {
    const { repo, chem } = seeded()
    expect(() => repo.deleteDeck(chem.id, { mode: 'move', to: chem.id })).toThrow(/another/)
  })

  it('delete_cards removes the cards and all their history in one go', () => {
    const { repo, chem, card } = seeded()
    repo.deleteDeck(chem.id, { mode: 'delete_cards' })
    expect(repo.getDeck(chem.id)).toBeUndefined()
    expect(repo.getCard(card.id)).toBeUndefined()
    expect(repo.listCheckSets(card.id)).toHaveLength(0)
    expect(repo.listBank(card.id)).toHaveLength(0)
  })

  it('deckStats counts cards and due ready cards per deck', () => {
    const { repo, chem, bio, card } = seeded()
    repo.setCardStatus(card.id, 'ready')
    expect(repo.deckStats('2026-01-06T00:00:00.000Z')).toEqual({ [chem.id]: { cards: 1, due: 1 }, [bio.id]: { cards: 0, due: 0 } })
  })
})
