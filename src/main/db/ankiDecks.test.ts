import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'

type DB = Database.Database
const T = '2026-01-01T00:00:00.000Z'

/** A database with every migration except 9 (or only those up to `upTo`), as if it predates nested Anki decks. */
function before(upTo = Infinity): DB {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db, MIGRATIONS.filter((m) => m.id !== 9 && m.id <= upTo))
  return db
}
const run9 = (db: DB) => migrate(db, MIGRATIONS.filter((m) => m.id === 9))

function deck(db: DB, id: string, name: string, parentId: string | null = null, created = T) {
  db.prepare('INSERT INTO decks (id, name, created_at, parent_id) VALUES (?, ?, ?, ?)').run(id, name, created, parentId)
}

/** A card with a mark, a review, a schedule, a bank entry and an appeal. */
function cardWithHistory(db: DB, id: string, deckId: string) {
  db.prepare(
    "INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at) VALUES (?, ?, ?, 'a', 'ready', ?, ?)"
  ).run(id, deckId, `Question ${id}`, T, T)
  db.prepare("INSERT INTO check_sets (id, card_id, version, author, json, created_at) VALUES (?, ?, 1, 'generator', '{}', ?)").run(`cs-${id}`, id, T)
  db.prepare("INSERT INTO marker_profiles (id, marker, model_version, t_yes, t_no, calibrated_at, report_json) VALUES (?, 'm', 'v', 0.5, 0.5, ?, '{}')").run(
    `mp-${id}`,
    T
  )
  db.prepare(
    "INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, reason, created_at) VALUES (?, ?, ?, ?, 'x', '[]', 'correct', 'ok', ?)"
  ).run(`mark-${id}`, id, `cs-${id}`, `mp-${id}`, T)
  db.prepare(
    "INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES (?, ?, ?, 3, 'auto', '{}', '{\"s\":2}', ?)"
  ).run(`rl-${id}`, id, `mark-${id}`, T)
  db.prepare("INSERT INTO fsrs_cards (card_id, state_json, due_at) VALUES (?, '{\"s\":2}', ?)").run(id, T)
  db.prepare("INSERT INTO bank_entries (id, card_id, answer, expected_verdict, source, created_at) VALUES (?, ?, 'x', 'correct', 'user', ?)").run(`b-${id}`, id, T)
  db.prepare("INSERT INTO appeals (id, mark_id, transcript_json, created_at) VALUES (?, ?, '[]', ?)").run(`ap-${id}`, `mark-${id}`, T)
}

/** Every history row, plus each card row without its deck. */
function history(db: DB) {
  const all = (sql: string) => db.prepare(sql).all()
  return {
    cards: (all('SELECT * FROM cards ORDER BY id') as { deck_id: string }[]).map(({ deck_id: _d, ...rest }) => rest),
    marks: all('SELECT * FROM marks ORDER BY id'),
    review_log: all('SELECT * FROM review_log ORDER BY id'),
    fsrs: all('SELECT * FROM fsrs_cards ORDER BY card_id'),
    bank: all('SELECT * FROM bank_entries ORDER BY id'),
    appeals: all('SELECT * FROM appeals ORDER BY id'),
    check_sets: all('SELECT * FROM check_sets ORDER BY id')
  }
}

/** Every deck's path, joined by " / ". */
function paths(db: DB): string[] {
  const decks = db.prepare('SELECT id, name, parent_id FROM decks').all() as { id: string; name: string; parent_id: string | null }[]
  const byId = new Map(decks.map((d) => [d.id, d]))
  const path = (d: (typeof decks)[number]): string => (d.parent_id ? `${path(byId.get(d.parent_id)!)} / ${d.name}` : d.name)
  return decks.map(path).sort()
}
const deckOf = (db: DB, cardId: string) => (db.prepare('SELECT deck_id FROM cards WHERE id = ?').get(cardId) as { deck_id: string }).deck_id
const getDeck = (db: DB, id: string) => db.prepare('SELECT * FROM decks WHERE id = ?').get(id) as { name: string; parent_id: string | null; state?: string } | undefined

describe('nested_anki_decks migration (9)', () => {
  it('turns a flat "Biology::Cells" deck with 5 cards into Cells under Biology, history unchanged', () => {
    const db = before()
    deck(db, 'flat', 'Biology::Cells')
    const ids = ['c1', 'c2', 'c3', 'c4', 'c5']
    for (const id of ids) cardWithHistory(db, id, 'flat')
    const was = history(db)
    run9(db)
    expect(paths(db)).toEqual(['Biology', 'Biology / Cells'])
    const cells = getDeck(db, 'flat')!
    expect(cells.name).toBe('Cells')
    expect(getDeck(db, cells.parent_id!)).toMatchObject({ name: 'Biology', parent_id: null })
    expect(ids.map((id) => deckOf(db, id))).toEqual(ids.map(() => 'flat'))
    expect(history(db)).toEqual(was)
  })

  it('merges a flat deck into an existing nested deck, with its subdecks, and removes it', () => {
    const db = before()
    deck(db, 'bio', 'Biology')
    deck(db, 'cells', 'Cells', 'bio')
    deck(db, 'org', 'Organelles', 'cells')
    deck(db, 'flat', ' biology :: CELLS ')
    deck(db, 'flatOrg', 'organelles', 'flat')
    deck(db, 'flatMem', 'Membranes', 'flat')
    for (const id of ['n1', 'n2']) cardWithHistory(db, id, 'cells')
    for (const id of ['f1', 'f2', 'f3', 'f4', 'f5']) cardWithHistory(db, id, 'flat')
    cardWithHistory(db, 'o1', 'flatOrg')
    cardWithHistory(db, 'm1', 'flatMem')
    const was = history(db)
    run9(db)
    expect(getDeck(db, 'flat')).toBeUndefined()
    expect(getDeck(db, 'flatOrg')).toBeUndefined()
    expect(paths(db)).toEqual(['Biology', 'Biology / Cells', 'Biology / Cells / Membranes', 'Biology / Cells / Organelles'])
    expect(['n1', 'n2', 'f1', 'f2', 'f3', 'f4', 'f5'].map((id) => deckOf(db, id))).toEqual(Array(7).fill('cells'))
    expect(deckOf(db, 'o1')).toBe('org')
    expect(deckOf(db, 'm1')).toBe('flatMem')
    expect(getDeck(db, 'flatMem')?.parent_id).toBe('cells')
    expect(history(db)).toEqual(was)
  })

  it('moves a flat deck that has subdecks in place, keeping its subdecks and state', () => {
    const db = before()
    deck(db, 'flat', 'Biology::Cells')
    deck(db, 'org', 'Organelles', 'flat')
    db.prepare("UPDATE decks SET state = 'archived' WHERE id = 'flat'").run()
    cardWithHistory(db, 'o1', 'org')
    run9(db)
    expect(paths(db)).toEqual(['Biology', 'Biology / Cells', 'Biology / Cells / Organelles'])
    expect(getDeck(db, 'flat')).toMatchObject({ name: 'Cells', state: 'archived' })
    expect(getDeck(db, getDeck(db, 'flat')!.parent_id!)).toMatchObject({ name: 'Biology', state: 'active' })
    expect(deckOf(db, 'o1')).toBe('org')
  })

  it('resolves deep paths level by level, reusing existing levels case-insensitively', () => {
    const db = before()
    deck(db, 'a', 'a')
    deck(db, 'deep', 'A::B::C')
    deck(db, 'deep2', 'A :: b ::::D')
    run9(db)
    expect(paths(db)).toEqual(['a', 'a / B', 'a / B / C', 'a / B / D'])
    expect(getDeck(db, 'deep')?.name).toBe('C')
    expect(getDeck(db, 'deep2')?.name).toBe('D')
    expect(getDeck(db, getDeck(db, 'deep')!.parent_id!)?.parent_id).toBe('a')
  })

  it('resolves a flat subdeck from its own parent', () => {
    const db = before()
    deck(db, 'sci', 'Science')
    deck(db, 'flat', 'Biology::Cells', 'sci')
    run9(db)
    expect(paths(db)).toEqual(['Science', 'Science / Biology', 'Science / Biology / Cells'])
  })

  it('leaves other decks alone, including a name of only separators', () => {
    const db = before()
    deck(db, 'bio', 'Biology')
    deck(db, 'odd', '::')
    deck(db, 'colon', 'Ratio: 1:2')
    run9(db)
    expect(paths(db)).toEqual(['::', 'Biology', 'Ratio: 1:2'])
  })

  it('merges two flat decks that name the same nested deck', () => {
    const db = before()
    deck(db, 'f1', 'Biology::Cells', null, '2026-01-01')
    deck(db, 'f2', 'biology :: cells', null, '2026-01-02')
    cardWithHistory(db, 'c1', 'f1')
    cardWithHistory(db, 'c2', 'f2')
    run9(db)
    expect(paths(db)).toEqual(['Biology', 'Biology / Cells'])
    expect([deckOf(db, 'c1'), deckOf(db, 'c2')]).toEqual(['f1', 'f1'])
  })

  it('changes only decks and cards.deck_id, leaving other tables alone', () => {
    const db = before()
    db.exec('CREATE TABLE deck_notes (deck_id TEXT NOT NULL, note TEXT NOT NULL)')
    deck(db, 'bio', 'Biology')
    deck(db, 'cells', 'Cells', 'bio')
    deck(db, 'flat', 'Biology::Cells')
    cardWithHistory(db, 'c1', 'flat')
    db.exec("INSERT INTO deck_notes VALUES ('cells', 'kept'), ('flat', 'also kept')")
    db.prepare("INSERT INTO exam_sessions (id, decks_json, size, started_at) VALUES ('e1', '[\"flat\"]', 1, ?)").run(T)
    const was = history(db)
    run9(db)
    expect(getDeck(db, 'flat')).toBeUndefined()
    expect(deckOf(db, 'c1')).toBe('cells')
    expect(history(db)).toEqual(was)
    expect(db.prepare('SELECT * FROM deck_notes ORDER BY deck_id').all()).toEqual([
      { deck_id: 'cells', note: 'kept' },
      { deck_id: 'flat', note: 'also kept' }
    ])
    expect(db.prepare('SELECT decks_json FROM exam_sessions').get()).toEqual({ decks_json: '["flat"]' })
  })

  it('merges a flat "Ratio::" into its sibling "Ratio"', () => {
    const db = before()
    deck(db, 'ratio', 'Ratio')
    deck(db, 'flat', 'Ratio::')
    cardWithHistory(db, 'r1', 'ratio')
    cardWithHistory(db, 'r2', 'flat')
    run9(db)
    expect(paths(db)).toEqual(['Ratio'])
    expect(getDeck(db, 'flat')).toBeUndefined()
    expect([deckOf(db, 'r1'), deckOf(db, 'r2')]).toEqual(['ratio', 'ratio'])
  })

  it('runs straight after migration 5, before 7, 8 and 10, and the rest still apply', () => {
    const db = before(5)
    deck(db, 'flat', 'Biology::Cells')
    db.prepare("INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at) VALUES ('c', 'flat', 'q', 'a', 'ready', ?, ?)").run(T, T)
    run9(db)
    expect(paths(db)).toEqual(['Biology', 'Biology / Cells'])
    migrate(db)
    const applied = (db.prepare('SELECT id FROM schema_migrations ORDER BY id').all() as { id: number }[]).map((r) => r.id)
    expect(applied).toEqual(MIGRATIONS.map((m) => m.id).sort((a, b) => a - b))
    expect(getDeck(db, 'flat')).toMatchObject({ name: 'Cells', state: 'active' })
    expect(deckOf(db, 'c')).toBe('flat')
  })
})
