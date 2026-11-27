import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'

describe('review_log_imported_source migration', () => {
  it('keeps every review-log entry and index, accepts every existing source and imported, refuses others', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 21)
    )
    const t = '2026-01-01T00:00:00.000Z'
    db.exec(`
      INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
      INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
        VALUES ('c', 'd', 'q', 'a', 'ready', 0, '${t}', '${t}');
    `)
    const ins = db.prepare(
      `INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at, answer_ms, superseded_by, undone_at)
       VALUES (?, 'c', NULL, ?, ?, '{}', '{"x":1}', ?, ?, ?, ?)`
    )
    ins.run('l1', 1, 'auto', t, 1200, null, null)
    ins.run('l2', 3, 'manual', t, null, null, '2026-01-02T00:00:00.000Z')
    ins.run('l4', 4, 'appeal_override', t, 5, null, null)
    ins.run('l3', 2, 'self_rated_unsure', t, 5, 'l4', null)
    const before = db.prepare('SELECT * FROM review_log ORDER BY id').all()
    const indexes = () =>
      (db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'review_log' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[])
    const indexesBefore = indexes()
    expect(indexesBefore.map((i) => i.name)).toEqual(['review_log_card', 'review_log_reviewed_at'])
    expect(() => ins.run('x', 1, 'imported', t, null, null, null)).toThrow(/CHECK/)

    migrate(db)
    expect(db.prepare('SELECT * FROM review_log ORDER BY id').all()).toEqual(before)
    expect(indexes()).toEqual(indexesBefore)
    for (const [i, source] of ['auto', 'manual', 'self_rated_unsure', 'appeal_override', 'imported'].entries()) {
      expect(() => ins.run(`n${i}`, 1, source, t, null, null, null)).not.toThrow()
    }
    expect(() => ins.run('bad', 1, 'other', t, null, null, null)).toThrow(/CHECK/)
    expect(() => ins.run('bad2', 5, 'imported', t, null, null, null)).toThrow(/CHECK/)
    // The self-reference still names review_log, and cascades from cards still apply.
    expect(db.pragma('foreign_key_check')).toEqual([])
    db.prepare("DELETE FROM cards WHERE id = 'c'").run()
    expect(db.prepare('SELECT count(*) AS n FROM review_log').get()).toEqual({ n: 0 })
  })
})
