import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { emptyState } from '../domain/scheduler'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('mcq_cards migration', () => {
  it('turns existing cards into free cards with no options, otherwise unchanged', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id < 6)
    )
    const t = '2026-01-01T00:00:00.000Z'
    db.exec(`
      INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
      INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
        VALUES ('c', 'd', 'q', 'a', 'ready', 1, '${t}', '${t}');
      INSERT INTO fsrs_cards (card_id, state_json, due_at) VALUES ('c', '${JSON.stringify(emptyState(new Date(t)))}', '${t}');
    `)
    migrate(db)
    const repo = new Repo(db)
    expect(repo.getCard('c')).toEqual({
      id: 'c',
      deck_id: 'd',
      question: 'q',
      answer: 'a',
      status: 'ready',
      status_reason: null,
      manual_marking: true,
      active_check_set_id: null,
      created_at: t,
      updated_at: t,
      kind: 'free',
      mcq: null
    })
    expect(repo.getFsrsState('c')!.due_at).toBe(t)
    expect(() => db.prepare("UPDATE cards SET kind = 'other' WHERE id = 'c'").run()).toThrow(/CHECK/)
  })
})
