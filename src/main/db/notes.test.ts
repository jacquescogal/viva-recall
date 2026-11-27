import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('migration 19 card_notes', () => {
  it('leaves existing cards standalone', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id < 19))
    const before = new Repo(db)
    const deck = before.createDeck('Biology')
    db.prepare(
      "INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at) VALUES ('c1', ?, 'Q', 'A', 'ready', 0, 't', 't')"
    ).run(deck.id)
    migrate(db)
    const repo = new Repo(db)
    expect(repo.getCard('c1')!.note).toBeNull()
    expect(repo.getCard('c1')!.kind).toBe('free')
    expect(repo.getCard('c1')).not.toHaveProperty('note_id')
  })

  it('refuses unknown note kinds and an ordinal without a note', () => {
    const repo = memoryRepo()
    expect(() =>
      repo.db.prepare("INSERT INTO notes (id, kind, fields_json, created_at, updated_at) VALUES ('n', 'basic', '{}', 't', 't')").run()
    ).toThrow(/CHECK/)
    const card = repo.createCard(repo.createDeck('D').id, 'Q', 'A')
    expect(() => repo.db.prepare('UPDATE cards SET note_ord = 0 WHERE id = ?').run(card.id)).toThrow(/CHECK/)
  })
})

describe('Repo notes', () => {
  function pair() {
    const repo = memoryRepo()
    const deck = repo.createDeck('Biology')
    const note = repo.createNote('reverse', { front: 'Mitochondria', back: 'Powerhouse of the cell' })
    const a = repo.createCard(deck.id, 'Mitochondria', 'Powerhouse of the cell', { note: { id: note.id, ord: 0 } })
    const b = repo.createCard(deck.id, 'Powerhouse of the cell', 'Mitochondria', { note: { id: note.id, ord: 1 } })
    return { repo, deck, note, a, b }
  }

  it('maps a card to its note and lists the note with its cards', () => {
    const { repo, note, a, b } = pair()
    expect(repo.getCard(a.id)!.note).toEqual({ id: note.id, kind: 'reverse', ord: 0 })
    expect(repo.getCard(b.id)!.note).toEqual({ id: note.id, kind: 'reverse', ord: 1 })
    expect(repo.getNote(note.id)).toMatchObject({
      kind: 'reverse',
      fields: { front: 'Mitochondria', back: 'Powerhouse of the cell' },
      cards: [
        { id: a.id, ord: 0 },
        { id: b.id, ord: 1 }
      ]
    })
    expect(repo.listCards().every((c) => c.note?.id === note.id)).toBe(true)
    expect(repo.getNote('missing')).toBeUndefined()
  })

  it('keeps ordinals unique within a note', () => {
    const { repo, deck, note } = pair()
    expect(() => repo.createCard(deck.id, 'Q', 'A', { note: { id: note.id, ord: 0 } })).toThrow(/UNIQUE/)
    const other = repo.createCard(deck.id, 'Q', 'A')
    expect(() => repo.setCardNote(other.id, note.id, 1)).toThrow(/UNIQUE/)
    expect(repo.getCard(other.id)!.note).toBeNull()
  })

  it('updates fields and finds siblings', () => {
    const { repo, note, a, b, deck } = pair()
    repo.updateNoteFields(note.id, { front: 'ATP synthase', back: 'Makes ATP' })
    expect(repo.getNote(note.id)!.fields).toEqual({ front: 'ATP synthase', back: 'Makes ATP' })
    expect(() => repo.updateNoteFields('missing', {})).toThrow(/no longer exists/)
    expect(repo.noteSiblingIds(a.id)).toEqual([b.id])
    expect(repo.noteSiblingIds(b.id)).toEqual([a.id])
    expect(repo.noteSiblingIds(repo.createCard(deck.id, 'Q', 'A').id)).toEqual([])
  })

  it('deletes the note with its last card only', () => {
    const { repo, note, a, b } = pair()
    repo.deleteCard(a.id)
    expect(repo.getCard(b.id)!.note).toEqual({ id: note.id, kind: 'reverse', ord: 1 })
    expect(repo.getNote(note.id)!.cards).toEqual([{ id: b.id, ord: 1, tags: [] }])
    repo.deleteCard(b.id)
    expect(repo.getNote(note.id)).toBeUndefined()
  })

  it('deletes notes when their deck is deleted with its cards', () => {
    const { repo, note, deck } = pair()
    repo.deleteDeck(deck.id, { mode: 'delete_cards' })
    expect(repo.getNote(note.id)).toBeUndefined()
  })

  it('duplicates a note card as a standalone card', () => {
    const { repo, note, a, deck } = pair()
    const cs = repo.insertCheckSet({ card_id: a.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
    repo.setActiveCheckSet(a.id, cs.id)
    const copy = repo.duplicateCard(a.id, deck.id)
    expect(copy.note).toBeNull()
    expect(copy.question).toBe('Mitochondria')
    expect(repo.getNote(note.id)!.cards).toHaveLength(2)
  })
})
