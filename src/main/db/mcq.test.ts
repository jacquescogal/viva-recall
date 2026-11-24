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

describe('mcq_marks migration', () => {
  it('keeps existing marks and their links, and accepts marks without a check set or profile', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id < 7)
    )
    const t = '2026-01-01T00:00:00.000Z'
    db.exec(`
      INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
      INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
        VALUES ('c', 'd', 'q', 'a', 'ready', 0, '${t}', '${t}');
      INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES ('cs', 'c', 1, 'generator', '{}', '${t}');
      INSERT INTO marker_profiles (id, marker, model_version, t_yes, t_no, calibrated_at, report_json)
        VALUES ('p', 'jev', 'm', 0.7, 0.3, '${t}', '{}');
      INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, subtype, reason, suspect, created_at, answer_ms)
        VALUES ('m', 'c', 'cs', 'p', 'ans', '{}', 'wrong', 'off_target', 'r', 1, '${t}', 900);
      INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at)
        VALUES ('l', 'c', 'm', 1, 'auto', '{}', '{}', '${t}');
      INSERT INTO appeals (id, mark_id, transcript_json, old_check_set_id, created_at) VALUES ('a', 'm', '[]', 'cs', '${t}');
    `)
    migrate(db)
    const repo = new Repo(db)
    expect(repo.getMark('m')).toMatchObject({ check_set_id: 'cs', marker_profile_id: 'p', verdict: 'wrong', suspect: true, answer_ms: 900 })
    expect(repo.findReviewLogByMark('m')!.id).toBe('l')
    expect(repo.listAppealsForCard('c').map((a) => a.id)).toEqual(['a'])
    const m2 = repo.insertMark({
      card_id: 'c', check_set_id: null, marker_profile_id: null, learner_answer: 'x', results: {}, verdict: 'correct', subtype: null, reason: 'r'
    })
    expect(repo.getMark(m2.id)).toMatchObject({ check_set_id: null, marker_profile_id: null })
    expect(db.pragma('foreign_key_check')).toEqual([])
    expect(() => db.prepare("INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES ('x', 'c', 'nope', 1, 'auto', '{}', '{}', 't')").run()).toThrow(/FOREIGN KEY/)
  })
})
