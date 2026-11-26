import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

const t = '2026-01-01T00:00:00.000Z'

/** A database at migration 12 with a card, a study mark with an appeal, and a finished exam on the card. */
function v12() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(
    db,
    MIGRATIONS.filter((m) => m.id <= 12)
  )
  db.exec(`
    INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
    INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
      VALUES ('c', 'd', 'q', 'a', 'ready', 0, '${t}', '${t}');
    INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES ('cs', 'c', 1, 'generator', '{}', '${t}');
    INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, subtype, reason, created_at)
      VALUES ('m', 'c', 'cs', NULL, 'ans', '{}', 'wrong', NULL, 'r', '${t}');
    INSERT INTO appeals (id, mark_id, transcript_json, proposal_json, fix_type, final_verdict, old_check_set_id, created_at, closed_at)
      VALUES ('a', 'm', '[{"role":"user","content":"hi"}]', NULL, 'learner_wrong', 'wrong', 'cs', '${t}', '${t}');
    INSERT INTO exam_sessions (id, decks_json, size, started_at, finished_at, score) VALUES ('e', '[]', 1, '${t}', '${t}', 0);
    INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, check_set_id, answer, verdict, reason, answered_at)
      VALUES ('e', 0, 'c', 'free', 'q', 'a', 'cs', 'ans', 'wrong', 'r', '${t}');
  `)
  return db
}

describe('exam_appeals migration', () => {
  it('keeps existing appeals, adds exam answer appeals, check results and adjusted marks', () => {
    const db = v12()
    migrate(db)
    const repo = new Repo(db)
    expect(repo.getAppeal('a')).toMatchObject({ mark_id: 'm', exam_id: null, exam_position: null, fix_type: 'learner_wrong', transcript: [{ role: 'user', content: 'hi' }] })
    expect(repo.examAnswers('e')[0]).toMatchObject({ results: null, adjusted_from: null, verdict: 'wrong' })
    const exam = repo.createAppeal(null, 'cs', { examId: 'e', position: 0 })
    expect(exam).toMatchObject({ mark_id: null, exam_id: 'e', exam_position: 0 })
    expect(repo.listAppealsForCard('c').map((a) => a.id).sort()).toEqual(['a', exam.id].sort())
    expect(db.pragma('foreign_key_check')).toEqual([])
    // An appeal disputes exactly one thing.
    expect(() =>
      db.prepare("INSERT INTO appeals (id, mark_id, exam_id, exam_position, transcript_json, created_at) VALUES ('x', 'm', 'e', 0, '[]', 't')").run()
    ).toThrow(/CHECK/)
    expect(() => db.prepare("INSERT INTO appeals (id, transcript_json, created_at) VALUES ('y', '[]', 't')").run()).toThrow(/CHECK/)
    expect(() => db.prepare("INSERT INTO appeals (id, exam_id, transcript_json, created_at) VALUES ('z', 'e', '[]', 't')").run()).toThrow(/CHECK/)
  })

  it('overrides a marked exam verdict, rescoring and remembering the original until it is restored', () => {
    const db = v12()
    migrate(db)
    const repo = new Repo(db)
    expect(repo.overrideExamVerdict('e', 0, 'wrong', 'same', null)).toBe(false)
    expect(repo.overrideExamVerdict('e', 0, 'correct', 'appeal says so', null)).toBe(true)
    expect(repo.examAnswers('e')[0]).toMatchObject({ verdict: 'correct', adjusted_from: 'wrong', reason: 'appeal says so', check_set_id: 'cs' })
    expect(repo.getExamSession('e')!.score).toBe(1)
    expect(repo.overrideExamVerdict('e', 0, 'wrong', 'back again', null)).toBe(true)
    expect(repo.examAnswers('e')[0]).toMatchObject({ verdict: 'wrong', adjusted_from: null })
    expect(repo.getExamSession('e')!.score).toBe(0)
    // A study mark is never touched by it.
    expect(repo.getMark('m')!.verdict).toBe('wrong')
  })

  it('moves the answer to a new check set with its results even when the verdict is kept', () => {
    const db = v12()
    migrate(db)
    db.exec(`
      UPDATE exam_answers SET results_json = '{"kp1":{"p":0.1,"band":"no"}}';
      INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES ('cs2', 'c', 2, 'appeal_agent', '{}', '${t}');
      INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES ('cs3', 'c', 3, 'appeal_agent', '{}', '${t}');
    `)
    const repo = new Repo(db)
    const results = { kp1: { p: 0.2, band: 'no' as const }, kp3: { p: 0.1, band: 'no' as const } }
    expect(repo.overrideExamVerdict('e', 0, 'wrong', 'kept', 'cs2', results)).toBe(true)
    expect(repo.examAnswers('e')[0]).toMatchObject({ check_set_id: 'cs2', results, verdict: 'wrong', reason: 'r', adjusted_from: null })
    expect(repo.getExamSession('e')!.score).toBe(0)
    // Same set again with the same verdict: nothing to change.
    expect(repo.overrideExamVerdict('e', 0, 'wrong', 'kept', 'cs2', results)).toBe(false)
    // Without the new set's results, the old set's results are dropped rather than kept.
    expect(repo.overrideExamVerdict('e', 0, 'wrong', 'kept', 'cs3', null)).toBe(true)
    expect(repo.examAnswers('e')[0]).toMatchObject({ check_set_id: 'cs3', results: null, verdict: 'wrong', adjusted_from: null })
    // A verdict change with no new set keeps the set and its results.
    db.exec(`UPDATE exam_answers SET results_json = '{"kp1":{"p":0.9,"band":"yes"}}'`)
    expect(repo.overrideExamVerdict('e', 0, 'correct', 'misjudged', null)).toBe(true)
    expect(repo.examAnswers('e')[0]).toMatchObject({ check_set_id: 'cs3', results: { kp1: { p: 0.9, band: 'yes' } }, verdict: 'correct', adjusted_from: 'wrong' })
    expect(repo.getExamSession('e')!.score).toBe(1)
  })

  it('looks up which card and check-set ids still exist in bulk', () => {
    const db = v12()
    migrate(db)
    const repo = new Repo(db)
    expect(repo.existingCardIds(['c', 'gone', 'c'])).toEqual(new Set(['c']))
    expect(repo.existingCheckSetIds(['cs', 'gone'])).toEqual(new Set(['cs']))
    expect(repo.existingCardIds([])).toEqual(new Set())
  })
})
