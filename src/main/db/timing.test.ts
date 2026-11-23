import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { emptyState } from '../domain/scheduler'
import { sampleCheckSet } from '../testing/helpers'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('answer_timing migration', () => {
  it('leaves existing marks and reviews untimed (null, not zero)', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 3)
    )
    const t = '2026-01-01T00:00:00.000Z'
    db.exec(`
      INSERT INTO decks (id, name, created_at) VALUES ('d', 'Deck', '${t}');
      INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at) VALUES ('c', 'd', 'q', 'a', 'ready', '${t}', '${t}');
      INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES ('cs', 'c', 1, 'generator', '${JSON.stringify(sampleCheckSet())}', '${t}');
      INSERT INTO marker_profiles (id, marker, model_version, t_yes, t_no, calibrated_at, report_json) VALUES ('p', 'jev', 'v', 0.7, 0.3, '${t}', '{}');
      INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, reason, created_at)
        VALUES ('m', 'c', 'cs', 'p', 'x', '{}', 'correct', 'ok', '${t}');
      INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at)
        VALUES ('l', 'c', 'm', 3, 'auto', '{}', '{}', '${t}');
    `)
    migrate(db)
    const repo = new Repo(db)
    expect(repo.getMark('m')!.answer_ms).toBeNull()
    expect(repo.getReviewLog('l')!.answer_ms).toBeNull()

    // New rows store the duration.
    const log = repo.appendReviewLog({
      card_id: 'c',
      mark_id: null,
      rating: 3,
      source: 'manual',
      state_before: emptyState(new Date(t)),
      state_after: emptyState(new Date(t)),
      reviewed_at: t,
      answer_ms: 1234
    })
    expect(log.answer_ms).toBe(1234)
  })
})
