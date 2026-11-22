import Database from 'better-sqlite3'
import type { CheckSet } from '@shared/checkSet'
import { migrate } from '../db/connection'
import { Repo } from '../db/repo'

export function memoryRepo(): Repo {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
  return new Repo(db)
}

const crit = { true: 'yes case', false: 'no case' }

export function sampleCheckSet(): CheckSet {
  return {
    schema_version: 1,
    key_points: [
      { id: 'kp1', instructions: 'Does `learner_answer` say borrowing gets more expensive?', criteria: crit, grounded: true },
      { id: 'kp2', instructions: 'Does `learner_answer` say spending falls because borrowing costs more?', criteria: crit, grounded: true }
    ],
    misconceptions: [
      { id: 'mc1', instructions: 'Does `learner_answer` claim higher rates increase spending?', criteria: crit, why_wrong: 'Reversed.' }
    ],
    off_target: [],
    rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }] },
    test_answers: [
      { answer: 'loans cost more so people buy less', expected: 'correct', category: 'paraphrase' },
      { answer: 'higher rates make people spend more', expected: 'wrong', category: 'misconception' },
      { answer: 'loans cost more', expected: 'wrong', category: 'incomplete' }
    ],
    quality_warnings: [],
    accuracy_warnings: []
  }
}
