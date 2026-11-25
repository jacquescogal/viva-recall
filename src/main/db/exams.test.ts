import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'

describe('exams migration', () => {
  it('applies to a database that already has migration 10, adding the exam tables', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 7 || m.id === 10)
    )
    migrate(db)
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name)
    expect(tables).toEqual(expect.arrayContaining(['exam_sessions', 'exam_answers']))
    const ids = (db.prepare('SELECT id FROM schema_migrations ORDER BY id').all() as { id: number }[]).map((r) => r.id)
    expect(ids).toEqual(MIGRATIONS.map((m) => m.id).sort((a, b) => a - b))
    expect(ids).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8, 10]))
  })
})
