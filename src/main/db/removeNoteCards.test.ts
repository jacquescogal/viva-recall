import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { mediaRef } from '@shared/richText'
import type { MarkerProfile } from '@shared/types'
import { KeywordMarker } from '../testing/fakeMarker'
import { CardService } from '../services/cards'
import { ExamService } from '../services/exam'
import { GenerationQueue } from '../services/generation'
import { MarkingService } from '../services/marking'
import { MediaService } from '../services/media'
import { Scheduler } from '../domain/scheduler'
import { discardFailedBackup, FAILED_BACKUP_SUFFIX, migrate, openDatabase, SafetyBackupError, verifyBackup } from './connection'
import { parseBackupName } from './backup-names'
import { BackupService, planPrune } from '../services/backup'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'
import type { Cipher } from '../config'
import { AppContext } from '../context'
import { solarSystemTemplatePath } from '../templates/template'
import { openWithSafetyRetry, safetyBackupDialog } from '../startup'

const T = '2026-11-20T10:00:00.000Z'
const IMG_NOTE = 'c'.repeat(64)
const IMG_FREE = 'd'.repeat(64)
const CS = JSON.stringify({ key_points: [], misconceptions: [], test_answers: [], quality_warnings: [], accuracy_warnings: [] })
const STATE = JSON.stringify({ due: T, stability: 1, difficulty: 5, elapsed_days: 0, scheduled_days: 0, reps: 1, lapses: 0, state: 2, last_review: T })

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/**
 * A database at migration 22 holding a cloze card, a reverse pair (one buried by the other's rating), a lone reverse
 * card whose sibling was deleted earlier and two free cards, each with checks (two versions for the cloze card), marks,
 * review history, schedules, bank entries, tags, generation jobs and repair sessions; study appeals on the cloze and a
 * free card; a finished exam that asked the cloze card and a free card, each with an exam appeal; and a running exam
 * with a saved, not yet marked answer to a reverse card.
 */
function seed(db: Database.Database): void {
  db.exec(`
INSERT INTO decks (id, name, created_at) VALUES ('d', 'Bio', '${T}');
INSERT INTO notes (id, kind, fields_json, created_at, updated_at) VALUES
  ('n-cloze', 'cloze', '${JSON.stringify({ text: `The {{c1::nucleus}} ${mediaRef(IMG_NOTE, 'cell')}`, extra: '' })}', '${T}', '${T}'),
  ('n-rev', 'reverse', '{"front":"Mitochondria","back":"Powerhouse"}', '${T}', '${T}'),
  ('n-lone', 'reverse', '{"front":"Ribosome","back":"Makes proteins"}', '${T}', '${T}');
INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at, note_id, note_ord, buried_until, buried_by_log) VALUES
  ('f1', 'd', 'What is ATP? ${mediaRef(IMG_FREE, 'atp')}', 'Energy currency', 'ready', 0, '${T}', '${T}', NULL, NULL, NULL, NULL),
  ('f2', 'd', 'What is DNA?', 'Genetic material', 'ready', 0, '${T}', '${T}', NULL, NULL, NULL, NULL),
  ('c1', 'd', 'The […] holds DNA', 'nucleus', 'ready', 0, '${T}', '${T}', 'n-cloze', 1, NULL, NULL),
  ('r0', 'd', 'Mitochondria', 'Powerhouse', 'ready', 0, '${T}', '${T}', 'n-rev', 0, NULL, NULL),
  ('r1', 'd', 'Powerhouse', 'Mitochondria', 'ready', 0, '${T}', '${T}', 'n-rev', 1, '2026-11-21T00:00:00.000Z', 'log-r0'),
  ('lone', 'd', 'Makes proteins', 'Ribosome', 'ready', 0, '${T}', '${T}', 'n-lone', 1, NULL, NULL);
INSERT INTO marker_profiles (id, marker, model_version, t_yes, t_no, calibrated_at, report_json) VALUES ('p', 'jev', 'm', 0.7, 0.3, '${T}', '{}');
`)
  const card = (id: string) => {
    db.prepare("INSERT INTO check_sets (id, card_id, parent_id, version, author, json, created_at) VALUES (?, ?, NULL, 1, 'generator', ?, ?)").run(`cs-${id}`, id, CS, T)
    db.prepare('UPDATE cards SET active_check_set_id = ? WHERE id = ?').run(`cs-${id}`, id)
    db.prepare("INSERT INTO bank_entries (id, card_id, answer, expected_verdict, source, created_at) VALUES (?, ?, 'x', 'correct', 'seeded', ?)").run(`bank-${id}`, id, T)
    db.prepare("INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, reason, created_at) VALUES (?, ?, ?, 'p', 'a', '{}', 'correct', 'ok', ?)").run(`mark-${id}`, id, `cs-${id}`, T)
    db.prepare("INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES (?, ?, ?, 3, 'auto', '{}', ?, ?)").run(`log-${id}`, id, `mark-${id}`, STATE, T)
    db.prepare('INSERT INTO fsrs_cards (card_id, state_json, due_at) VALUES (?, ?, ?)').run(id, STATE, T)
    db.prepare("INSERT INTO generation_jobs (id, card_id, attempt, status, created_at, updated_at) VALUES (?, ?, 0, 'done', ?, ?)").run(`job-${id}`, id, T, T)
    db.prepare("INSERT INTO repair_sessions (id, card_id, check_set_id, transcript_json, created_at) VALUES (?, ?, ?, '[]', ?)").run(`repair-${id}`, id, `cs-${id}`, T)
    db.prepare("INSERT INTO card_tags (card_id, tag) VALUES (?, 'bio')").run(id)
  }
  for (const id of ['f1', 'f2', 'c1', 'r0', 'r1', 'lone']) card(id)
  // A second version of the cloze card's checks, parented on the first, made by an appeal.
  db.exec(`
INSERT INTO check_sets (id, card_id, parent_id, version, author, json, created_at) VALUES ('cs-c1-v2', 'c1', 'cs-c1', 2, 'appeal_agent', '${CS}', '${T}');
UPDATE cards SET active_check_set_id = 'cs-c1-v2' WHERE id = 'c1';
INSERT INTO appeals (id, mark_id, transcript_json, old_check_set_id, new_check_set_id, created_at, closed_at) VALUES
  ('ap-c1', 'mark-c1', '[]', 'cs-c1', 'cs-c1-v2', '${T}', '${T}'),
  ('ap-f1', 'mark-f1', '[]', 'cs-f1', NULL, '${T}', NULL);
INSERT INTO exam_sessions (id, decks_json, size, time_limit_ms, started_at, finished_at, score) VALUES
  ('exam', '[{"id":"d","name":"Bio"}]', 2, NULL, '${T}', '${T}', 1);
INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, check_set_id, answer, verdict, reason, answered_at) VALUES
  ('exam', 0, 'c1', 'free', 'The […] holds DNA', 'nucleus', 'cs-c1', 'nucleus', 'correct', 'Right.', '${T}'),
  ('exam', 1, 'f2', 'free', 'What is DNA?', 'Genetic material', 'cs-f2', 'proteins', 'wrong', 'Not proteins.', '${T}');
INSERT INTO appeals (id, exam_id, exam_position, transcript_json, old_check_set_id, created_at) VALUES
  ('ap-exam-c1', 'exam', 0, '[]', 'cs-c1', '${T}'),
  ('ap-exam-f2', 'exam', 1, '[]', 'cs-f2', '${T}');
INSERT INTO exam_sessions (id, decks_json, size, time_limit_ms, started_at) VALUES ('exam2', '[]', 1, NULL, '2026-11-21T10:00:00.000Z');
INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, check_set_id, answer, answered_at) VALUES
  ('exam2', 0, 'r1', 'free', 'Powerhouse', 'Mitochondria', 'cs-r1', 'Mitochondria', '2026-11-21T10:01:00.000Z');
INSERT INTO media (hash, mime, bytes, created_at) VALUES ('${IMG_NOTE}', 'image/png', 1, '${T}'), ('${IMG_FREE}', 'image/png', 1, '${T}');
`)
}

/** Every reference to a card, check set, mark, review-log entry or exam answer that names nothing, by relation. */
function orphans(db: Database.Database): Record<string, number> {
  const checks: Record<string, string> = {
    'cards.active_check_set_id': 'SELECT count(*) FROM cards WHERE active_check_set_id IS NOT NULL AND active_check_set_id NOT IN (SELECT id FROM check_sets)',
    'check_sets.card_id': 'SELECT count(*) FROM check_sets WHERE card_id NOT IN (SELECT id FROM cards)',
    'check_sets.parent_id': 'SELECT count(*) FROM check_sets WHERE parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM check_sets)',
    'bank_entries.card_id': 'SELECT count(*) FROM bank_entries WHERE card_id NOT IN (SELECT id FROM cards)',
    'marks.card_id': 'SELECT count(*) FROM marks WHERE card_id NOT IN (SELECT id FROM cards)',
    'marks.check_set_id': 'SELECT count(*) FROM marks WHERE check_set_id IS NOT NULL AND check_set_id NOT IN (SELECT id FROM check_sets)',
    'fsrs_cards.card_id': 'SELECT count(*) FROM fsrs_cards WHERE card_id NOT IN (SELECT id FROM cards)',
    'review_log.card_id': 'SELECT count(*) FROM review_log WHERE card_id NOT IN (SELECT id FROM cards)',
    'review_log.mark_id': 'SELECT count(*) FROM review_log WHERE mark_id IS NOT NULL AND mark_id NOT IN (SELECT id FROM marks)',
    'review_log.superseded_by': 'SELECT count(*) FROM review_log WHERE superseded_by IS NOT NULL AND superseded_by NOT IN (SELECT id FROM review_log)',
    'generation_jobs.card_id': 'SELECT count(*) FROM generation_jobs WHERE card_id NOT IN (SELECT id FROM cards)',
    'repair_sessions.card_id': 'SELECT count(*) FROM repair_sessions WHERE card_id NOT IN (SELECT id FROM cards)',
    'repair_sessions.check_set_id': 'SELECT count(*) FROM repair_sessions WHERE check_set_id IS NOT NULL AND check_set_id NOT IN (SELECT id FROM check_sets)',
    'card_tags.card_id': 'SELECT count(*) FROM card_tags WHERE card_id NOT IN (SELECT id FROM cards)',
    'appeals.mark_id': 'SELECT count(*) FROM appeals WHERE mark_id IS NOT NULL AND mark_id NOT IN (SELECT id FROM marks)',
    'appeals.exam_answer':
      'SELECT count(*) FROM appeals a WHERE a.exam_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM exam_answers q WHERE q.exam_id = a.exam_id AND q.position = a.exam_position)',
    'appeals.exam_answer_card': 'SELECT count(*) FROM appeals a JOIN exam_answers q ON q.exam_id = a.exam_id AND q.position = a.exam_position WHERE q.card_id NOT IN (SELECT id FROM cards)',
    'appeals.old_check_set_id': 'SELECT count(*) FROM appeals WHERE old_check_set_id IS NOT NULL AND old_check_set_id NOT IN (SELECT id FROM check_sets)',
    'appeals.new_check_set_id': 'SELECT count(*) FROM appeals WHERE new_check_set_id IS NOT NULL AND new_check_set_id NOT IN (SELECT id FROM check_sets)'
  }
  return Object.fromEntries(Object.entries(checks).map(([k, sql]) => [k, db.prepare(sql).pluck().get() as number]).filter(([, n]) => n !== 0))
}

const ids = (db: Database.Database, sql: string) => (db.prepare(sql).pluck().all() as string[]).sort()

/** The database file, its backups folder and the migration-22 file seeded as `seed` says. */
function oldDatabase() {
  const dir = mkdtempSync(join(tmpdir(), 'vr-notes-'))
  dirs.push(dir)
  const file = join(dir, 'study.db')
  const old = new Database(file)
  migrate(
    old,
    MIGRATIONS.filter((m) => m.id <= 22)
  )
  old.pragma('foreign_keys = ON')
  seed(old)
  expect(old.pragma('foreign_key_check')).toEqual([])
  old.close()
  return { dir, file, backupsDir: join(dir, 'backups') }
}

describe('migration 23 remove_note_cards', () => {
  it('takes the pre-migration backup first, then deletes every cloze and reverse card with every row naming one', () => {
    const { file, backupsDir } = oldDatabase()
    const db = openDatabase(file, { backupsDir, now: () => new Date(2026, 10, 27, 9, 0, 0) })

    // The backup was written before the migration ran: it still holds everything at migration 22.
    expect(readdirSync(backupsDir)).toEqual(['study-20261127-090000-pre-migration.db'])
    const backup = new Database(join(backupsDir, 'study-20261127-090000-pre-migration.db'), { readonly: true })
    expect(backup.prepare('SELECT max(id) FROM schema_migrations').pluck().get()).toBe(22)
    expect(ids(backup, 'SELECT id FROM cards')).toEqual(['c1', 'f1', 'f2', 'lone', 'r0', 'r1'])
    expect(ids(backup, 'SELECT id FROM notes')).toEqual(['n-cloze', 'n-lone', 'n-rev'])
    expect(ids(backup, "SELECT id FROM review_log WHERE card_id IN ('c1', 'r0', 'r1')")).toEqual(['log-c1', 'log-r0', 'log-r1'])
    backup.close()

    // Only the two free cards remain, with all of their own rows: the lone reverse card goes too.
    expect(db.prepare('SELECT id FROM schema_migrations WHERE id = 23').pluck().get()).toBe(23)
    expect(ids(db, 'SELECT id FROM cards')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT id FROM check_sets')).toEqual(['cs-f1', 'cs-f2'])
    expect(ids(db, 'SELECT id FROM marks')).toEqual(['mark-f1', 'mark-f2'])
    expect(ids(db, 'SELECT id FROM review_log')).toEqual(['log-f1', 'log-f2'])
    expect(ids(db, 'SELECT card_id FROM fsrs_cards')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT card_id FROM bank_entries')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT card_id FROM generation_jobs')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT card_id FROM repair_sessions')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT card_id FROM card_tags')).toEqual(['f1', 'f2'])
    expect(ids(db, 'SELECT id FROM appeals')).toEqual(['ap-exam-f2', 'ap-f1'])
    expect(db.prepare("SELECT active_check_set_id FROM cards WHERE id = 'f1'").pluck().get()).toBe('cs-f1')

    // The note schema is gone; nothing names a deleted card.
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('notes', 'cards_note_ord', 'cards_buried_by_log')").all()).toEqual([])
    const cols = (db.prepare('PRAGMA table_info(cards)').all() as { name: string }[]).map((c) => c.name)
    expect(cols.filter((c) => ['note_id', 'note_ord', 'buried_by_log'].includes(c))).toEqual([])
    expect(cols).toEqual(expect.arrayContaining(['kind', 'options_json', 'fixing', 'fixing_since', 'suspended', 'buried_until']))
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL").pluck().all()).toEqual(['cards_deck'])
    expect(db.pragma('foreign_key_check')).toEqual([])
    expect(db.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    expect(orphans(db)).toEqual({})
    db.close()
  })

  it('keeps the exam readable: its score and every question snapshot, the cloze one included', () => {
    const { file, backupsDir } = oldDatabase()
    const repo = new Repo(openDatabase(file, { backupsDir }))
    const profile = { id: 'p', marker: 'jev' } as MarkerProfile
    const exams = new ExamService(repo, () => new KeywordMarker({}), async () => profile)
    const exam = exams.get('exam')
    expect(exam.score).toBe(1)
    expect(exam.results!.map((r) => [r.question, r.answer_key, r.learner_answer, r.verdict, r.reason])).toEqual([
      ['The […] holds DNA', 'nucleus', 'nucleus', 'correct', 'Right.'],
      ['What is DNA?', 'Genetic material', 'proteins', 'wrong', 'Not proteins.']
    ])
    // The deleted card's answer can no longer be disputed; the free card's still has its appeal.
    expect(exam.results!.map((r) => r.disputable)).toEqual([false, true])
    expect(exams.list().map((e) => e.id)).toEqual(['exam2', 'exam'])
    repo.db.close()
  })

  it('reports that a never-marked answer to a deleted card can’t be marked: its checks no longer exist', async () => {
    const { file, backupsDir } = oldDatabase()
    const repo = new Repo(openDatabase(file, { backupsDir }))
    const profile = { id: 'p', marker: 'jev', t_yes: 0.7, t_no: 0.3 } as MarkerProfile
    const exams = new ExamService(repo, () => new KeywordMarker({}), async () => profile)
    const before = exams.get('exam2').questions[0]
    expect(before).toMatchObject({ question: 'Powerhouse', answered: true, answer: 'Mitochondria' })
    const done = await exams.finish('exam2')
    expect(done.results![0]).toMatchObject({ question: 'Powerhouse', answer_key: 'Mitochondria', learner_answer: 'Mitochondria', verdict: null, disputable: false })
    expect(done.results![0].mark_error).toMatch(/checks no longer exist/)
    repo.db.close()
  })

  it('leaves the app working on what is left: study, tags, media and export', () => {
    const { dir, file, backupsDir } = oldDatabase()
    const repo = new Repo(openDatabase(file, { backupsDir }))
    expect(repo.listCards().map((c) => c.id).sort()).toEqual(['f1', 'f2'])
    expect(repo.getCard('f1')).not.toHaveProperty('note')
    expect(repo.getCard('f1')).not.toHaveProperty('buried_by_log')
    expect(repo.cardTags('f1')).toEqual(['bio'])
    // Only the free card's image is still referenced; the one in the deleted note's passage is not.
    expect([...new MediaService(repo, join(dir, 'media')).referencedHashes()]).toEqual([IMG_FREE])
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
    const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => ({ chat: async () => '' }), concurrency: () => 0, onChange: () => {} })
    const cards = new CardService(repo, queue, marking, scheduler)
    const { csv, count } = cards.exportCsv(['f1', 'f2', 'c1', 'r0', 'r1', 'lone'])
    expect(count).toBe(2)
    expect(csv).not.toMatch(/nucleus|Mitochondria|Powerhouse/)
    repo.deleteCard('f2')
    expect(repo.db.pragma('foreign_key_check')).toEqual([])
    expect(orphans(repo.db)).toEqual({})
    repo.db.close()
  })

  it('is a no-op on a database with no notes, keeping every card row as it was', () => {
    const db = new Database(':memory:')
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id <= 22)
    )
    db.exec(`INSERT INTO decks (id, name, created_at) VALUES ('d', 'Bio', '${T}');
      INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at, kind, options_json, suspended, buried_until)
        VALUES ('m', 'd', 'Which?', 'A', 'ready', 1, '${T}', '${T}', 'mcq', '{"options":["A","B"],"correct":0}', 'user', '${T}');`)
    const before = db.prepare("SELECT id, deck_id, question, answer, status, manual_marking, kind, options_json, suspended, buried_until FROM cards").all()
    migrate(db)
    expect(db.prepare("SELECT id, deck_id, question, answer, status, manual_marking, kind, options_json, suspended, buried_until FROM cards").all()).toEqual(before)
    expect(() => db.prepare("INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at, kind) VALUES ('x', 'd', 'q', 'a', 'odd', 't', 't', 'free')").run()).toThrow(/CHECK/)
    db.pragma('foreign_keys = ON')
    db.prepare("DELETE FROM decks WHERE id = 'd'").run()
    expect(db.prepare('SELECT count(*) FROM cards').pluck().get()).toBe(0)
  })
})

describe('migration 23 needs a checked safety backup', () => {
  /** The schema version and card ids of a database file, read without migrating it. */
  const state = (file: string) => {
    const db = new Database(file, { readonly: true })
    try {
      return { version: db.prepare('SELECT max(id) FROM schema_migrations').pluck().get(), cards: ids(db, 'SELECT id FROM cards') }
    } finally {
      db.close()
    }
  }
  const AT_22 = { version: 22, cards: ['c1', 'f1', 'f2', 'lone', 'r0', 'r1'] }
  const MESSAGE = 'Couldn’t make a safety backup before removing cloze and reverse cards, so nothing was changed.'

  it('refuses to open when the backup can’t be written: the cards survive and the schema stays at 22', () => {
    const { file, backupsDir } = oldDatabase()
    writeFileSync(backupsDir, 'a file where the backups folder should be')
    const reported: unknown[] = []
    let error: unknown
    try {
      openDatabase(file, { backupsDir, onBackupError: (e) => reported.push(e) })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(SafetyBackupError)
    expect((error as SafetyBackupError).message).toBe(MESSAGE)
    expect((error as SafetyBackupError).migration.id).toBe(23)
    expect((error as SafetyBackupError).reason).toMatch(/EEXIST|ENOTDIR|exists|not a directory/i)
    // Refused outright, not reported as a recoverable backup failure.
    expect(reported).toEqual([])
    expect(state(file)).toEqual(AT_22)
  })

  it('refuses when no backups folder is set', () => {
    const { file } = oldDatabase()
    expect(() => openDatabase(file)).toThrow(MESSAGE)
    expect(state(file)).toEqual(AT_22)
  })

  it('refuses when the backup is written but holds the wrong number of cards, deleting nothing', () => {
    const { file, backupsDir } = oldDatabase()
    const tamper = (backup: string, db: Database.Database) => {
      const copy = new Database(backup)
      copy.pragma('foreign_keys = OFF')
      copy.prepare("DELETE FROM cards WHERE id = 'f2'").run()
      copy.close()
      verifyBackup(backup, db)
    }
    let error: unknown
    try {
      openDatabase(file, { backupsDir, checkBackup: tamper })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(SafetyBackupError)
    expect((error as SafetyBackupError).reason).toBe('the backup holds 5 cards but the database holds 6')
    expect(state(file)).toEqual(AT_22)
    // The failed copy is gone: nothing is left under a backup name (nor any SQLite side file).
    expect(readdirSync(backupsDir)).toEqual([])
  })

  it('refuses when the backup fails its integrity check', () => {
    const { file, backupsDir } = oldDatabase()
    const corrupt = (backup: string, db: Database.Database) => {
      writeFileSync(backup, 'not a database')
      verifyBackup(backup, db)
    }
    expect(() => openDatabase(file, { backupsDir, checkBackup: corrupt })).toThrow(MESSAGE)
    expect(state(file)).toEqual(AT_22)
    expect(readdirSync(backupsDir)).toEqual([])
  })

  /** A check that always fails, as a backup holding the wrong number of cards does. */
  const wrongCount = (backup: string, db: Database.Database) => {
    const copy = new Database(backup)
    copy.pragma('foreign_keys = OFF')
    copy.prepare("DELETE FROM cards WHERE id = 'f2'").run()
    copy.close()
    verifyBackup(backup, db)
  }

  it('three failed retries leave older good pre-migration backups alone, listed and kept by retention', () => {
    const { file, backupsDir } = oldDatabase()
    mkdirSync(backupsDir)
    const good = ['study-20261101-080000-pre-migration.db', 'study-20261102-080000-pre-migration.db', 'study-20261103-080000-pre-migration.db']
    for (const name of good) copyFileSync(file, join(backupsDir, name))
    let attempt = 0
    const db = openWithSafetyRetry(
      () => openDatabase(file, { backupsDir, now: () => new Date(2026, 10, 27, 9, 0, attempt), checkBackup: wrongCount }),
      () => (++attempt < 3 ? 'retry' : 'quit')
    )
    expect(db).toBeNull()
    expect(attempt).toBe(3)
    expect(state(file)).toEqual(AT_22)
    expect(readdirSync(backupsDir).sort()).toEqual(good)
    expect(planPrune(readdirSync(backupsDir), 7)).toEqual([])
    const live = new Database(file, { readonly: true })
    const svc = new BackupService({ dir: backupsDir, db: live, keepDays: () => 7 })
    expect(svc.list().map((b) => b.name).sort()).toEqual(good)
    live.close()
  })

  it('a failed copy that can’t be deleted is set aside under a name the backup list and retention ignore', () => {
    const { file, backupsDir } = oldDatabase()
    mkdirSync(backupsDir)
    // A directory can't be unlinked, but it can be renamed: the fallback path.
    const stuck = join(backupsDir, 'study-20261127-090000-pre-migration.db')
    mkdirSync(stuck)
    discardFailedBackup(stuck)
    const names = readdirSync(backupsDir)
    expect(names).toEqual([`study-20261127-090000-pre-migration.db${FAILED_BACKUP_SUFFIX}`])
    expect(names.map(parseBackupName)).toEqual([null])
    expect(planPrune(names, 7)).toEqual([])
    const live = new Database(file, { readonly: true })
    expect(new BackupService({ dir: backupsDir, db: live, keepDays: () => 7 }).list()).toEqual([])
    live.close()
  })

  it('runs the migration on Retry once the cause is fixed', () => {
    const { file, backupsDir } = oldDatabase()
    writeFileSync(backupsDir, 'in the way')
    const asked: string[] = []
    const db = openWithSafetyRetry(
      () => openDatabase(file, { backupsDir }),
      (e) => {
        asked.push(e.message)
        rmSync(backupsDir)
        return 'retry'
      }
    )
    expect(asked).toEqual([MESSAGE])
    expect(db).not.toBeNull()
    expect(db!.prepare('SELECT id FROM schema_migrations WHERE id = 23').pluck().get()).toBe(23)
    expect(ids(db!, 'SELECT id FROM cards')).toEqual(['f1', 'f2'])
    expect(readdirSync(backupsDir)).toHaveLength(1)
    db!.close()
  })

  it('Quit leaves everything as it was; other errors are not caught', () => {
    const { file, backupsDir } = oldDatabase()
    writeFileSync(backupsDir, 'in the way')
    expect(openWithSafetyRetry(() => openDatabase(file, { backupsDir }), () => 'quit')).toBeNull()
    expect(state(file)).toEqual(AT_22)
    expect(() =>
      openWithSafetyRetry(
        () => {
          throw new Error('disk on fire')
        },
        () => 'retry'
      )
    ).toThrow('disk on fire')
  })

  it('the message box offers Retry (default, Enter) and Quit (Esc) with the reason and the backups folder', () => {
    const box = safetyBackupDialog(new SafetyBackupError(MIGRATIONS.find((m) => m.id === 23)!, new Error('disk full')), '/data/backups')
    expect(box).toMatchObject({ message: MESSAGE, buttons: ['Retry', 'Quit'], defaultId: 0, cancelId: 1 })
    expect(box.detail).toContain('disk full.')
    expect(box.detail).toContain('/data/backups')
  })

  it('the app refuses to start on such a database, and starts once the backup works', () => {
    const { dir, file, backupsDir } = oldDatabase()
    writeFileSync(backupsDir, 'in the way')
    const cipher: Cipher = { isAvailable: () => true, encrypt: (t) => Buffer.from(t), decrypt: (b) => b.toString() }
    const options = {
      dbFile: file,
      backupsDir,
      mediaDir: join(dir, 'media'),
      fixturesFile: join(__dirname, '../../../resources/fixtures/fixtures.json'),
      solarSystemTemplateFile: solarSystemTemplatePath(),
      cipher,
      onCardChanged: () => {}
    }
    expect(() => new AppContext(options)).toThrow(MESSAGE)
    expect(state(file)).toEqual(AT_22)
    rmSync(backupsDir)
    const ctx = new AppContext(options)
    expect(ctx.repo.listCards().map((c) => c.id).sort()).toEqual(['f1', 'f2'])
    ctx.repo.db.close()
  })

  it('a non-destructive migration still opens when the backup fails, reporting the failure', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vr-notes-'))
    dirs.push(dir)
    const file = join(dir, 'study.db')
    const all = MIGRATIONS.filter((m) => !m.destructive)
    const old = new Database(file)
    migrate(
      old,
      all.filter((m) => m.id <= 21)
    )
    old.close()
    writeFileSync(join(dir, 'backups'), 'in the way')
    const reported: unknown[] = []
    const db = openDatabase(file, { backupsDir: join(dir, 'backups'), migrations: all, onBackupError: (e) => reported.push(e) })
    expect(reported).toHaveLength(1)
    // Every non-destructive migration ran; 23 (destructive) was never offered.
    expect(db.prepare('SELECT max(id) FROM schema_migrations').pluck().get()).toBe(Math.max(...all.map((m) => m.id)))
    expect(db.prepare('SELECT id FROM schema_migrations WHERE id = 23').pluck().get()).toBeUndefined()
    db.close()
  })
})
