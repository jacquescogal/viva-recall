import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('migration 24 card_variants', () => {
  it('upgrades a migration-23 database with rows: every card uses variants, has no error, and its jobs make none', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 23)
    )
    const t = '2026-01-01T00:00:00.000Z'
    db.exec(`
      INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
      INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
        VALUES ('c1', 'd', 'q1', 'a1', 'ready', 0, '${t}', '${t}'), ('c2', 'd', 'q2', 'a2', 'queued', 1, '${t}', '${t}');
      INSERT INTO generation_jobs (id, card_id, status, created_at, updated_at) VALUES ('j', 'c2', 'queued', '${t}', '${t}');
    `)
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'card_variants'").get()).toBeUndefined()

    migrate(db)
    expect(db.prepare('SELECT id FROM schema_migrations WHERE id = 24').pluck().get()).toBe(24)
    expect(db.prepare('SELECT id, use_variants, variant_error FROM cards ORDER BY id').all()).toEqual([
      { id: 'c1', use_variants: 1, variant_error: null },
      { id: 'c2', use_variants: 1, variant_error: null }
    ])
    expect(db.prepare('SELECT variants FROM generation_jobs').pluck().all()).toEqual([0])
    expect(db.prepare('SELECT COUNT(*) FROM card_variants').pluck().get()).toBe(0)

    const repo = new Repo(db)
    expect(repo.getCard('c1')).toMatchObject({ question: 'q1', answer: 'a1', status: 'ready', use_variants: true, variant_error: null })
    expect(repo.nextQueuedJobs(5)).toEqual([{ id: 'j', card_id: 'c2', attempt: 0, variants: false }])
    expect(repo.listVariants('c1')).toEqual([])

    // A variant row takes the column defaults and goes with its card.
    db.exec(`INSERT INTO card_variants (id, card_id, text, prompt_version, source_question, source_answer, created_at)
      VALUES ('v', 'c1', 'Q1 again?', 'variants-x', 'q1', 'a1', '${t}')`)
    expect(repo.getVariant('v')).toMatchObject({ stale: false, stale_reason: null })
    db.prepare("DELETE FROM cards WHERE id = 'c1'").run()
    expect(db.prepare('SELECT COUNT(*) FROM card_variants').pluck().get()).toBe(0)
  })
})
