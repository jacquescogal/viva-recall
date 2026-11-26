import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'
import { memoryRepo } from '../testing/helpers'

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

describe('exam flags and deferred marking (migration 11)', () => {
  const question = (i: number) => ({
    card_id: `c${i}`,
    kind: 'free' as const,
    question: `Q${i}?`,
    answer_key: `A${i}`,
    check_set_id: null,
    mcq: null,
    choices: null
  })
  const T = '2026-11-25T10:00:00.000Z'

  it('keeps marks of answers saved before it, unflagged', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 10)
    )
    db.prepare("INSERT INTO exam_sessions (id, decks_json, size, started_at) VALUES ('e1', '[]', 1, ?)").run(T)
    db.prepare(
      "INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, answer, verdict, reason, answered_at) VALUES ('e1', 0, 'c', 'free', 'Q', 'A', 'mine', 'correct', 'ok', ?)"
    ).run(T)
    migrate(db)
    const [row] = new Repo(db).examAnswers('e1')
    expect(row).toMatchObject({ answer: 'mine', verdict: 'correct', reason: 'ok', flagged: false, mark_error: null })
  })

  it('saves and replaces answers while running, summing think time; a changed answer loses its mark', () => {
    const repo = memoryRepo()
    const id = repo.createExam({ decks: [], time_limit_ms: null, started_at: T, questions: [question(0), question(1)] })
    expect(repo.saveExamAnswer(id, 0, { answer: 'first', answer_ms: 1_000, answered_at: T })).toBe(true)
    expect(repo.saveExamAnswer(id, 0, { answer: 'second', answer_ms: 500, answered_at: T })).toBe(true)
    expect(repo.saveExamAnswer(id, 9, { answer: 'x', answer_ms: 1, answered_at: T })).toBe(false)
    expect(repo.examAnswers(id)[0]).toMatchObject({ answer: 'second', answer_ms: 1_500, verdict: null })
    // An older exam's mark stays on an unchanged re-save, and goes on a changed one.
    repo.finishExam(id, T, 'not answered')
    expect(repo.recordExamMark(id, 0, { verdict: 'correct', reason: 'ok' })).toBe(true)
    repo.db.prepare('UPDATE exam_sessions SET finished_at = NULL WHERE id = ?').run(id)
    repo.saveExamAnswer(id, 0, { answer: 'second', answer_ms: null, answered_at: T })
    expect(repo.examAnswers(id)[0]).toMatchObject({ verdict: 'correct', answer_ms: 1_500 })
    repo.saveExamAnswer(id, 0, { answer: 'third', answer_ms: null, answered_at: T })
    expect(repo.examAnswers(id)[0]).toMatchObject({ verdict: null, reason: null })
  })

  it('refuses saves and flags once the exam is finished', () => {
    const repo = memoryRepo()
    const id = repo.createExam({ decks: [], time_limit_ms: null, started_at: T, questions: [question(0)] })
    expect(repo.setExamFlag(id, 0, true)).toBe(true)
    expect(repo.examAnswers(id)[0].flagged).toBe(true)
    expect(repo.setExamFlag(id, 0, false)).toBe(true)
    expect(repo.examAnswers(id)[0].flagged).toBe(false)
    repo.finishExam(id, T, 'not answered')
    expect(repo.setExamFlag(id, 0, true)).toBe(false)
    expect(repo.saveExamAnswer(id, 0, { answer: 'late', answer_ms: 1, answered_at: T })).toBe(false)
  })

  it('marks a saved answer once, rescoring; records failures until then', () => {
    const repo = memoryRepo()
    const id = repo.createExam({ decks: [], time_limit_ms: null, started_at: T, questions: [question(0), question(1)] })
    repo.saveExamAnswer(id, 0, { answer: 'a', answer_ms: 1, answered_at: T })
    repo.finishExam(id, T, 'not answered')
    expect(repo.getExamSession(id)!.score).toBe(0)
    repo.recordExamMarkError(id, 0, 'Jev is down')
    expect(repo.examAnswers(id)[0]).toMatchObject({ verdict: null, mark_error: 'Jev is down' })
    expect(repo.recordExamMark(id, 0, { verdict: 'correct', reason: 'ok' })).toBe(true)
    expect(repo.recordExamMark(id, 0, { verdict: 'wrong', reason: 'again' })).toBe(false)
    expect(repo.examAnswers(id)[0]).toMatchObject({ verdict: 'correct', mark_error: null })
    expect(repo.getExamSession(id)!.score).toBe(1)
    // The unanswered question was set wrong by finishing and is not "saved", so it can't be marked.
    expect(repo.recordExamMark(id, 1, { verdict: 'correct', reason: 'x' })).toBe(false)
  })
})
