import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export type Migration = {
  id: number
  name: string
  sql?: string
  run?: (db: Database.Database) => void
  /**
   * Set on a migration that deletes the learner's data. On an existing database it runs only after a pre-migration
   * backup that was written and checked (see `openDatabase`); `what` completes "Couldn't make a safety backup before …".
   */
  destructive?: { what: string }
}

/** Trims deck names and renames case-insensitive duplicates (oldest keeps its name) so a unique index can be added. */
function dedupeDeckNames(db: Database.Database): void {
  const decks = db.prepare('SELECT id, name FROM decks ORDER BY created_at, id').all() as { id: string; name: string }[]
  const taken = new Set<string>()
  const update = db.prepare('UPDATE decks SET name = ? WHERE id = ?')
  for (const d of decks) {
    const base = d.name.trim() || 'Untitled deck'
    let name = base
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})`
    taken.add(name.toLowerCase())
    if (name !== d.name) update.run(name, d.id)
  }
}

/**
 * Rebuilds `marks` with nullable `check_set_id` and `marker_profile_id` (SQLite can't drop NOT NULL in
 * place). The new table is derived from the current definition, so columns and indexes added by any
 * other migration are kept whether or not it has run. Only migrations up to 6 are assumed. The runner
 * turns foreign keys off, so review_log/appeals keep referring to "marks" after the rename.
 */
function relaxMarkRefs(db: Database.Database): void {
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'marks'").get() as { sql: string }
  const relaxed = table.sql
    .replace(/^CREATE TABLE\s+"?marks"?/i, 'CREATE TABLE marks_new')
    .replace(/(check_set_id\s+TEXT)\s+NOT NULL/i, '$1')
    .replace(/(marker_profile_id\s+TEXT)\s+NOT NULL/i, '$1')
  if (/check_set_id\s+TEXT\s+NOT NULL|marker_profile_id\s+TEXT\s+NOT NULL/i.test(relaxed)) throw new Error('marks: could not relax references')
  const indexes = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'marks' AND sql IS NOT NULL")
    .all() as { sql: string }[]
  const cols = (db.prepare('PRAGMA table_info(marks)').all() as { name: string }[]).map((c) => `"${c.name}"`).join(', ')
  db.exec(relaxed)
  db.exec(`INSERT INTO marks_new (${cols}) SELECT ${cols} FROM marks`)
  db.exec('DROP TABLE marks')
  db.exec('ALTER TABLE marks_new RENAME TO marks')
  for (const ix of indexes) db.exec(ix.sql)
}

/**
 * Rebuilds `review_log` so its `source` CHECK also accepts 'imported' (SQLite can't change a CHECK in place). As
 * `relaxMarkRefs` does, the new table is derived from the current definition, so every column and index any other
 * migration added is kept. The runner turns foreign keys off; `superseded_by` still names `review_log` after the swap.
 */
function allowImportedSource(db: Database.Database): void {
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'review_log'").get() as { sql: string }
  const check = /(source\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*source\s+IN\s*\()([^)]*)(\)\s*\))/i
  if (!check.test(table.sql)) throw new Error('review_log: could not find the source check')
  const rebuilt = table.sql
    .replace(/^CREATE TABLE\s+"?review_log"?/i, 'CREATE TABLE review_log_new')
    .replace(check, (_m, open: string, list: string, close: string) => (/'imported'/.test(list) ? `${open}${list}${close}` : `${open}${list},'imported'${close}`))
  const indexes = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'review_log' AND sql IS NOT NULL")
    .all() as { sql: string }[]
  const cols = (db.prepare('PRAGMA table_info(review_log)').all() as { name: string }[]).map((c) => `"${c.name}"`).join(', ')
  db.exec(rebuilt)
  db.exec(`INSERT INTO review_log_new (${cols}) SELECT ${cols} FROM review_log`)
  db.exec('DROP TABLE review_log')
  db.exec('ALTER TABLE review_log_new RENAME TO review_log')
  for (const ix of indexes) db.exec(ix.sql)
}

/**
 * Deletes every card of a note (all cloze cards and both cards of every reverse note: the only note kinds) with every
 * row that names one, then drops `notes` and the card columns `note_id`, `note_ord` and `buried_by_log`. The runner
 * turns foreign keys off, so nothing cascades: each table is cleared explicitly, in the order `Repo.deleteCard` uses.
 * Exam answers are snapshots with no foreign keys and are kept, so past exams stay readable; appeals on them go, as
 * they reference the deleted check sets. `cards` is rebuilt from its current definition (SQLite can't drop a column
 * with a foreign key or CHECK), so every other column and index any migration added is kept.
 */
function removeNoteCards(db: Database.Database): void {
  db.exec(`
CREATE TEMP TABLE doomed_cards AS SELECT id FROM cards WHERE note_id IS NOT NULL;
CREATE TEMP TABLE doomed_marks AS SELECT id FROM marks WHERE card_id IN (SELECT id FROM doomed_cards);
CREATE TEMP TABLE doomed_check_sets AS SELECT id FROM check_sets WHERE card_id IN (SELECT id FROM doomed_cards);
CREATE TEMP TABLE doomed_logs AS SELECT id FROM review_log WHERE card_id IN (SELECT id FROM doomed_cards);
UPDATE cards SET active_check_set_id = NULL WHERE id IN (SELECT id FROM doomed_cards);
UPDATE review_log SET superseded_by = NULL WHERE superseded_by IN (SELECT id FROM doomed_logs) AND id NOT IN (SELECT id FROM doomed_logs);
DELETE FROM review_log WHERE id IN (SELECT id FROM doomed_logs);
DELETE FROM repair_sessions WHERE card_id IN (SELECT id FROM doomed_cards) OR check_set_id IN (SELECT id FROM doomed_check_sets);
DELETE FROM appeals WHERE mark_id IN (SELECT id FROM doomed_marks)
  OR (exam_id IS NOT NULL AND (exam_id, exam_position) IN (SELECT exam_id, position FROM exam_answers WHERE card_id IN (SELECT id FROM doomed_cards)))
  OR old_check_set_id IN (SELECT id FROM doomed_check_sets)
  OR new_check_set_id IN (SELECT id FROM doomed_check_sets);
DELETE FROM marks WHERE id IN (SELECT id FROM doomed_marks);
UPDATE check_sets SET parent_id = NULL WHERE parent_id IN (SELECT id FROM doomed_check_sets);
DELETE FROM check_sets WHERE id IN (SELECT id FROM doomed_check_sets);
DELETE FROM bank_entries WHERE card_id IN (SELECT id FROM doomed_cards);
DELETE FROM fsrs_cards WHERE card_id IN (SELECT id FROM doomed_cards);
DELETE FROM generation_jobs WHERE card_id IN (SELECT id FROM doomed_cards);
DELETE FROM card_tags WHERE card_id IN (SELECT id FROM doomed_cards);
DELETE FROM cards WHERE id IN (SELECT id FROM doomed_cards);
DROP TABLE doomed_cards;
DROP TABLE doomed_marks;
DROP TABLE doomed_check_sets;
DROP TABLE doomed_logs;
DROP INDEX IF EXISTS cards_note_ord;
DROP INDEX IF EXISTS cards_buried_by_log;
`)
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get() as { sql: string }
  const rebuilt = table.sql
    .replace(/^CREATE TABLE\s+"?cards"?/i, 'CREATE TABLE cards_new')
    .replace(/,\s*note_id\s+TEXT\s+REFERENCES\s+notes\s*\(\s*id\s*\)/i, '')
    .replace(/,\s*note_ord\s+INTEGER\s+CHECK\s*\(\s*\(\s*note_id IS NULL\s*\)\s*=\s*\(\s*note_ord IS NULL\s*\)\s*\)/i, '')
    .replace(/,\s*buried_by_log\s+TEXT/i, '')
  if (/note_id|note_ord|buried_by_log|notes/i.test(rebuilt)) throw new Error('cards: could not drop the note columns')
  const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL").all() as { sql: string }[]
  const dropped = new Set(['note_id', 'note_ord', 'buried_by_log'])
  const cols = (db.prepare('PRAGMA table_info(cards)').all() as { name: string }[])
    .filter((c) => !dropped.has(c.name))
    .map((c) => `"${c.name}"`)
    .join(', ')
  db.exec(rebuilt)
  db.exec(`INSERT INTO cards_new (${cols}) SELECT ${cols} FROM cards`)
  db.exec('DROP TABLE cards')
  db.exec('ALTER TABLE cards_new RENAME TO cards')
  for (const ix of indexes) db.exec(ix.sql)
  db.exec('DROP TABLE notes')
}

/**
 * Turns decks named like Anki paths ("A::B::C") into nested decks. Each is resolved from its own parent:
 * levels are trimmed (empty ones dropped) and matched by the per-parent name rule, missing ones created. A deck
 * whose place is free is moved and renamed in place (keeping id, state, subdecks and cards); otherwise it is
 * merged into the deck already there. Uses only columns that exist by migration 5. Only decks rows and cards.deck_id
 * change: no other table has a foreign key to decks (exam sessions keep deck ids as JSON, which is left as is).
 */
function nestAnkiDecks(db: Database.Database): void {
  type Row = { id: string; name: string; created_at: string; parent_id: string | null }
  const getDeck = db.prepare('SELECT id, name, created_at, parent_id FROM decks WHERE id = ?')
  const child = db.prepare("SELECT id FROM decks WHERE coalesce(parent_id, '') = ? AND lower(trim(name)) = lower(trim(?)) AND id IS NOT ?")
  const childrenOf = db.prepare('SELECT id, name FROM decks WHERE parent_id = ? ORDER BY created_at, id')
  const insert = db.prepare('INSERT INTO decks (id, name, created_at, parent_id) VALUES (?, ?, ?, ?)')
  const place = db.prepare('UPDATE decks SET name = ?, parent_id = ? WHERE id = ?')
  const reparent = db.prepare('UPDATE decks SET parent_id = ? WHERE id = ?')
  const moveCards = db.prepare('UPDATE cards SET deck_id = ? WHERE deck_id = ?')
  const del = db.prepare('DELETE FROM decks WHERE id = ?')
  const findChild = (parentId: string | null, name: string, exceptId: string | null = null) =>
    (child.get(parentId ?? '', name, exceptId) as { id: string } | undefined)?.id

  const merge = (src: string, dst: string): void => {
    moveCards.run(dst, src)
    for (const c of childrenOf.all(src) as { id: string; name: string }[]) {
      const same = findChild(dst, c.name, c.id)
      if (same) merge(c.id, same)
      else reparent.run(dst, c.id)
    }
    del.run(src)
  }

  const flat = (db.prepare("SELECT id FROM decks WHERE name LIKE '%::%' ORDER BY created_at, id").all() as { id: string }[]).map((r) => r.id)
  for (const deckId of flat) {
    const deck = getDeck.get(deckId) as Row | undefined
    if (!deck) continue // merged away as a subdeck of an earlier one
    const levels = deck.name.split('::').map((l) => l.trim()).filter(Boolean)
    if (!levels.length) continue
    let parentId = deck.parent_id
    for (const level of levels.slice(0, -1)) {
      let next = findChild(parentId, level)
      if (!next) {
        next = randomUUID()
        insert.run(next, level, deck.created_at, parentId)
      }
      parentId = next
    }
    const last = levels[levels.length - 1]
    const existing = findChild(parentId, last, deck.id)
    if (existing) merge(deck.id, existing)
    else place.run(last, parentId, deck.id)
  }
}

/** Numbered migrations. Append only; never edit a shipped migration. */
export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'init',
    sql: `
CREATE TABLE decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','generating','ready','needs_attention','failed')),
  status_reason TEXT,
  manual_marking INTEGER NOT NULL DEFAULT 0,
  active_check_set_id TEXT REFERENCES check_sets(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX cards_deck ON cards(deck_id);

CREATE TABLE check_sets (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES check_sets(id),
  version INTEGER NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('generator','user','appeal_agent')),
  fix_type TEXT,
  prompt_version TEXT,
  json TEXT NOT NULL,
  markability_passed INTEGER,
  saved_anyway INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (card_id, version)
);

CREATE TABLE bank_entries (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  answer TEXT NOT NULL,
  expected_verdict TEXT NOT NULL CHECK (expected_verdict IN ('correct','wrong')),
  source TEXT NOT NULL CHECK (source IN ('seeded','user','appeal')),
  created_at TEXT NOT NULL
);
CREATE INDEX bank_card ON bank_entries(card_id);

CREATE TABLE marker_profiles (
  id TEXT PRIMARY KEY,
  marker TEXT NOT NULL,
  model_version TEXT NOT NULL,
  t_yes REAL NOT NULL,
  t_no REAL NOT NULL,
  calibrated_at TEXT NOT NULL,
  report_json TEXT NOT NULL
);
CREATE INDEX marker_profiles_key ON marker_profiles(marker, model_version);

CREATE TABLE marks (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  check_set_id TEXT NOT NULL REFERENCES check_sets(id),
  marker_profile_id TEXT NOT NULL REFERENCES marker_profiles(id),
  learner_answer TEXT NOT NULL,
  results_json TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('correct','wrong','unsure')),
  subtype TEXT,
  reason TEXT NOT NULL,
  overridden INTEGER NOT NULL DEFAULT 0,
  suspect INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX marks_card ON marks(card_id, created_at);

CREATE TABLE fsrs_cards (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  due_at TEXT NOT NULL
);
CREATE INDEX fsrs_due ON fsrs_cards(due_at);

CREATE TABLE review_log (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  mark_id TEXT REFERENCES marks(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
  source TEXT NOT NULL CHECK (source IN ('auto','manual','self_rated_unsure','appeal_override')),
  state_before_json TEXT NOT NULL,
  state_after_json TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  superseded_by TEXT REFERENCES review_log(id)
);
CREATE INDEX review_log_card ON review_log(card_id, reviewed_at);

CREATE TABLE appeals (
  id TEXT PRIMARY KEY,
  mark_id TEXT NOT NULL REFERENCES marks(id),
  transcript_json TEXT NOT NULL,
  proposal_json TEXT,
  fix_type TEXT,
  final_verdict TEXT,
  old_check_set_id TEXT REFERENCES check_sets(id),
  new_check_set_id TEXT REFERENCES check_sets(id),
  created_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE generation_jobs (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('queued','generating','done','failed')),
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX generation_jobs_status ON generation_jobs(status, created_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE secrets (
  name TEXT PRIMARY KEY,
  ciphertext BLOB NOT NULL
);
`
  },
  {
    id: 2,
    name: 'repair_sessions',
    sql: `
ALTER TABLE check_sets ADD COLUMN markability_json TEXT;

CREATE TABLE repair_sessions (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  check_set_id TEXT REFERENCES check_sets(id),
  transcript_json TEXT NOT NULL,
  options_json TEXT,
  applied_action TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX repair_sessions_card ON repair_sessions(card_id, created_at);
`
  },
  {
    id: 3,
    name: 'unique_deck_names',
    run: (db) => {
      dedupeDeckNames(db)
      db.exec('CREATE UNIQUE INDEX decks_name_unique ON decks(lower(trim(name)))')
    }
  },
  {
    id: 4,
    name: 'answer_timing',
    // NULL means "not timed" (history from before timing existed), never zero.
    sql: `
ALTER TABLE marks ADD COLUMN answer_ms INTEGER;
ALTER TABLE review_log ADD COLUMN answer_ms INTEGER;
`
  },
  {
    id: 5,
    name: 'deck_hierarchy',
    // NULL parent = top-level. Names are unique among siblings; coalesce makes top-level decks siblings
    // (SQLite treats NULLs as distinct in unique indexes). No ON DELETE: the repo refuses to delete parents.
    sql: `
ALTER TABLE decks ADD COLUMN parent_id TEXT REFERENCES decks(id);
DROP INDEX decks_name_unique;
CREATE UNIQUE INDEX decks_name_unique_in_parent ON decks(coalesce(parent_id, ''), lower(trim(name)));
CREATE INDEX decks_parent ON decks(parent_id);
`
  },
  {
    id: 6,
    name: 'mcq_cards',
    // Existing cards become 'free'. options_json is {"options": string[], "correct": number}, NULL for free cards.
    sql: `
ALTER TABLE cards ADD COLUMN kind TEXT NOT NULL DEFAULT 'free' CHECK (kind IN ('free','mcq'));
ALTER TABLE cards ADD COLUMN options_json TEXT;
`
  },
  {
    id: 7,
    name: 'deck_states',
    // A deck's own state; its effective state (strictest of it and its ancestors) is derived in the repo.
    sql: `
ALTER TABLE decks ADD COLUMN state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','inactive','archived'));
`
  },
  {
    id: 8,
    name: 'exams',
    // Exam answers never go into marks/review_log. Each question snapshots its card so results outlive edits and
    // deletion: card_id and check_set_id deliberately have no foreign keys. decks_json is [{id, name}] as selected.
    sql: `
CREATE TABLE exam_sessions (
  id TEXT PRIMARY KEY,
  decks_json TEXT NOT NULL,
  size INTEGER NOT NULL,
  time_limit_ms INTEGER,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  score INTEGER
);
CREATE INDEX exam_sessions_started ON exam_sessions(started_at);

CREATE TABLE exam_answers (
  exam_id TEXT NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  card_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('free','mcq')),
  question TEXT NOT NULL,
  answer_key TEXT NOT NULL,
  check_set_id TEXT,
  mcq_json TEXT,
  choices_json TEXT,
  answer TEXT,
  verdict TEXT CHECK (verdict IN ('correct','wrong','unsure')),
  reason TEXT,
  answer_ms INTEGER,
  answered_at TEXT,
  PRIMARY KEY (exam_id, position)
);
`
  },
  {
    // Ids so far: 8 is exams, 9 nests flat Anki decks, 10 relaxes mark references. The runner applies by id, so 9
    // still runs before 10 on databases that already have 8.
    id: 9,
    name: 'nested_anki_decks',
    // Flat decks imported before nesting, named "A::B", become "B" under "A" (merged if that deck exists).
    run: nestAnkiDecks
  },
  {
    id: 10,
    name: 'mcq_marks',
    // Multiple-choice marks have no check set and no marker profile, so both become nullable.
    run: relaxMarkRefs
  },
  {
    id: 11,
    name: 'exam_flags_and_deferred_marking',
    // Answers are marked when the exam is submitted: a saved answer has answered_at and no verdict until then.
    // flagged = "come back to this"; mark_error = why marking that answer last failed (retried later).
    sql: `
ALTER TABLE exam_answers ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_answers ADD COLUMN mark_error TEXT;
`
  },
  {
    id: 12,
    name: 'card_fixing',
    // Set while the repair assistant's fix is processed ('regenerating' for a regenerate option), cleared when the card
    // gets a result status; fixing_since is when the fix was applied, for expiry.
    sql: `
ALTER TABLE cards ADD COLUMN fixing TEXT CHECK (fixing IN ('fixing','regenerating'));
ALTER TABLE cards ADD COLUMN fixing_since TEXT;
`
  },
  {
    id: 13,
    name: 'exam_appeals',
    // An appeal disputes either a study mark (mark_id) or an exam answer (exam_id + exam_position), never both.
    // appeals hasn't changed since migration 1, so it is rebuilt from that definition (the runner turns foreign
    // keys off). results_json = the marker's check results for a free-text exam answer (NULL for multiple choice
    // and older rows); adjusted_from = the verdict before an appeal changed it (NULL = not adjusted).
    sql: `
CREATE TABLE appeals_new (
  id TEXT PRIMARY KEY,
  mark_id TEXT REFERENCES marks(id),
  exam_id TEXT REFERENCES exam_sessions(id),
  exam_position INTEGER,
  transcript_json TEXT NOT NULL,
  proposal_json TEXT,
  fix_type TEXT,
  final_verdict TEXT,
  old_check_set_id TEXT REFERENCES check_sets(id),
  new_check_set_id TEXT REFERENCES check_sets(id),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  CHECK ((mark_id IS NULL) <> (exam_id IS NULL AND exam_position IS NULL)),
  CHECK ((exam_id IS NULL) = (exam_position IS NULL))
);
INSERT INTO appeals_new (id, mark_id, transcript_json, proposal_json, fix_type, final_verdict, old_check_set_id, new_check_set_id, created_at, closed_at)
  SELECT id, mark_id, transcript_json, proposal_json, fix_type, final_verdict, old_check_set_id, new_check_set_id, created_at, closed_at FROM appeals;
DROP TABLE appeals;
ALTER TABLE appeals_new RENAME TO appeals;
CREATE INDEX appeals_exam_answer ON appeals(exam_id, exam_position);
ALTER TABLE exam_answers ADD COLUMN results_json TEXT;
ALTER TABLE exam_answers ADD COLUMN adjusted_from TEXT CHECK (adjusted_from IN ('correct','wrong','unsure'));
`
  },
  {
    id: 14,
    name: 'review_log_undone',
    // When the learner undid this rating (NULL = not undone). Separate from superseded_by, where superseded_by = id
    // already means "retired by a schedule reset, still counted"; an undone entry no longer counts at all.
    sql: `
ALTER TABLE review_log ADD COLUMN undone_at TEXT;
`
  },
  {
    id: 15,
    name: 'card_suspend_bury',
    // suspended = why the card is out of study until unsuspended ('user' by the learner, 'leech' automatically;
    // NULL = not suspended). buried_until = the instant a burial ends (start of the next local day; NULL = never
    // buried). Both leave the schedule in fsrs_cards untouched.
    sql: `
ALTER TABLE cards ADD COLUMN suspended TEXT CHECK (suspended IN ('user','leech'));
ALTER TABLE cards ADD COLUMN buried_until TEXT;
`
  },
  {
    // Ids are fixed per change, not by arrival: 15 may be added after this one. The runner applies every id not yet
    // recorded, in id order, so gaps are fine.
    id: 16,
    name: 'deck_daily_limits',
    // Per-deck daily limits for new cards and reviews; NULL = no override (the Settings default applies). The index
    // lets today's reviews be counted without scanning the whole log.
    sql: `
ALTER TABLE decks ADD COLUMN new_per_day INTEGER;
ALTER TABLE decks ADD COLUMN reviews_per_day INTEGER;
CREATE INDEX IF NOT EXISTS review_log_reviewed_at ON review_log(reviewed_at);
`
  },
  {
    id: 17,
    name: 'deck_desired_retention',
    // Per-deck desired retention override; NULL = inherit (nearest ancestor with one, else the global setting).
    sql: `
ALTER TABLE decks ADD COLUMN desired_retention REAL;
`
  },
  {
    id: 18,
    name: 'card_tags',
    // Flat tags per card (src/shared/tags.ts). A card holds each tag once, compared case-insensitively by lower()
    // (ASCII, as tagKey); the lower(tag) index serves tag filters and the tags:list grouping.
    sql: `
CREATE TABLE card_tags (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  tag TEXT NOT NULL
);
CREATE UNIQUE INDEX card_tags_card_tag ON card_tags(card_id, lower(tag));
CREATE INDEX card_tags_tag ON card_tags(lower(tag));
`
  },
  {
    id: 19,
    name: 'card_notes',
    // A note owns text shared by sibling cards (fields_json: a JSON object of named strings; reverse = {front, back}).
    // Each card of a note has an ordinal unique within it (reverse: 0 = front→back, 1 = back→front; cloze: the gap
    // number). Cards keep their materialised question/answer and kind 'free'; standalone cards have both columns NULL.
    // A note is deleted with its last card, so the reference needs no ON DELETE.
    sql: `
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('reverse','cloze')),
  fields_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
ALTER TABLE cards ADD COLUMN note_id TEXT REFERENCES notes(id);
ALTER TABLE cards ADD COLUMN note_ord INTEGER CHECK ((note_id IS NULL) = (note_ord IS NULL));
CREATE UNIQUE INDEX cards_note_ord ON cards(note_id, note_ord) WHERE note_id IS NOT NULL;
`
  },
  {
    id: 20,
    name: 'buried_by_log',
    // The review-log entry whose rating buried this card as a sibling (NULL = not buried by a rating, or buried or
    // unburied by hand since). Undoing that rating unburies the cards that name it. No foreign key: a deleted
    // card's log ids only ever match nothing.
    sql: `
ALTER TABLE cards ADD COLUMN buried_by_log TEXT;
CREATE INDEX cards_buried_by_log ON cards(buried_by_log) WHERE buried_by_log IS NOT NULL;
`
  },
  {
    id: 21,
    name: 'media',
    // Card images, stored once as userData/media/<hash> (src/main/services/media.ts). hash is the SHA-256 of the
    // bytes (64 lowercase hex), mime the type detected from magic bytes, created_at the latest add (the sweep's grace).
    sql: `
CREATE TABLE media (
  hash TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`
  },
  {
    id: 22,
    name: 'review_log_imported_source',
    // Review history brought in by a deck package import is logged with source 'imported' (no mark).
    run: allowImportedSource
  },
  {
    id: 23,
    name: 'remove_note_cards',
    // Cloze and reverse cards are no longer supported: every card of a note goes, with its history, and so do notes
    // and the note columns. Destructive: it runs only after a pre-migration backup that was written and checked
    // (src/main/db/connection.ts).
    run: removeNoteCards,
    destructive: { what: 'removing cloze and reverse cards' }
  },
  {
    id: 24,
    name: 'card_variants',
    // Up to two reworded questions per free-text card (question-variants spec), marked with the card's own checks.
    // source_question/source_answer are the card text a variant was written (or last rechecked) for; editing the card
    // marks the others stale (stale_reason says why) and they are never asked until rechecked or replaced.
    // cards.use_variants is the card's "Use reworded questions" setting; cards.variant_error why the last writing-time
    // attempt made none. generation_jobs.variants: the job also writes reworded questions after the checks.
    sql: `
CREATE TABLE card_variants (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  source_question TEXT NOT NULL,
  source_answer TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  stale_reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX card_variants_card ON card_variants(card_id, created_at);
ALTER TABLE cards ADD COLUMN use_variants INTEGER NOT NULL DEFAULT 1;
ALTER TABLE cards ADD COLUMN variant_error TEXT;
ALTER TABLE generation_jobs ADD COLUMN variants INTEGER NOT NULL DEFAULT 0;
`
  },
  {
    id: 25,
    name: 'deck_exam_date',
    // A deck's exam date, a local calendar date (YYYY-MM-DD); NULL = none. Advice only (src/main/domain/planner.ts):
    // nothing schedules by it. Subdecks don't inherit it.
    sql: `
ALTER TABLE decks ADD COLUMN exam_date TEXT;
`
  },
  {
    id: 26,
    name: 'marks_question_shown',
    // The question a mark's answer was given to: a reworded question's text or the card's question at the time
    // (question-variants spec). NULL for marks made before this was recorded; appeals then use the card's question.
    sql: `
ALTER TABLE marks ADD COLUMN question_shown TEXT;
`
  }
]
