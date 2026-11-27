import Database from 'better-sqlite3'
import { describe, expect, it, vi } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { CardService } from '../services/cards'
import type { GenerationQueue } from '../services/generation'
import type { MarkingService } from '../services/marking'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'
import { Repo } from './repo'

describe('deck names', () => {
  it('rejects duplicates ignoring case and surrounding whitespace', () => {
    const repo = memoryRepo()
    repo.createDeck('Biology')
    expect(() => repo.createDeck(' biology ')).toThrow('A deck named “Biology” already exists')
    expect(repo.listDecks()).toHaveLength(1)
  })

  it('trims names and rejects blank ones', () => {
    const repo = memoryRepo()
    expect(repo.createDeck('  Chem  ').name).toBe('Chem')
    expect(() => repo.createDeck('   ')).toThrow(/blank/)
  })

  it('the database index enforces uniqueness even when the check is bypassed', () => {
    const repo = memoryRepo()
    repo.createDeck('Bio')
    expect(() => repo.db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('x', 'BIO ', 'now')").run()).toThrow(/UNIQUE/)
  })

  it('rename may change only the case of its own name, but not take another deck’s name', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('bio')
    const chem = repo.createDeck('Chem')
    expect(repo.renameDeck(bio.id, 'Bio').name).toBe('Bio')
    expect(() => repo.renameDeck(chem.id, 'BIO')).toThrow(/already exists/)
    expect(repo.getDeck(chem.id)!.name).toBe('Chem')
  })

  it('migration 3 renames existing duplicates, oldest keeps the name', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    db.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
    for (const m of MIGRATIONS.filter((m) => m.id < 3)) {
      db.pragma('foreign_keys = OFF')
      db.exec(m.sql!)
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?)').run(m.id, m.name, 'then')
      db.pragma('foreign_keys = ON')
    }
    const ins = db.prepare('INSERT INTO decks (id, name, created_at) VALUES (?, ?, ?)')
    ins.run('a', 'My deck', '2026-01-01')
    ins.run('b', 'my deck ', '2026-01-02')
    ins.run('c', 'My deck (2)', '2026-01-03')
    ins.run('d', 'MY DECK', '2026-01-04')
    migrate(db)
    const names = Object.fromEntries((db.prepare('SELECT id, name FROM decks').all() as { id: string; name: string }[]).map((r) => [r.id, r.name]))
    expect(names).toEqual({ a: 'My deck', b: 'my deck (2)', c: 'My deck (2) (2)', d: 'MY DECK (3)' })
    expect(() => new Repo(db).createDeck('my deck (3)')).toThrow(/already exists/)
  })
})

describe('deleting decks', () => {
  function seeded() {
    const repo = memoryRepo()
    const chem = repo.createDeck('Chemistry')
    const bio = repo.createDeck('Biology')
    const card = repo.createCard(chem.id, 'q', 'a')
    const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', fix_type: null, prompt_version: 'p', json: sampleCheckSet() })
    repo.setActiveCheckSet(card.id, cs.id)
    repo.setFsrsState(card.id, { s: 1 }, '2026-01-05T00:00:00.000Z')
    repo.addBankEntry(card.id, 'an answer', 'correct', 'appeal')
    return { repo, chem, bio, card }
  }

  it('an empty deck deletes without a mode', () => {
    const repo = memoryRepo()
    const d = repo.createDeck('Empty')
    repo.deleteDeck(d.id)
    expect(repo.getDeck(d.id)).toBeUndefined()
  })

  it('refuses a deck with cards when no mode is given', () => {
    const { repo, chem } = seeded()
    expect(() => repo.deleteDeck(chem.id)).toThrow(/has cards/)
    expect(repo.getDeck(chem.id)).toBeDefined()
  })

  it('move keeps the card, its schedule, checks and bank', () => {
    const { repo, chem, bio, card } = seeded()
    repo.deleteDeck(chem.id, { mode: 'move', to: bio.id })
    expect(repo.getDeck(chem.id)).toBeUndefined()
    expect(repo.getCard(card.id)!.deck_id).toBe(bio.id)
    expect(repo.getFsrsState(card.id)!.due_at).toBe('2026-01-05T00:00:00.000Z')
    expect(repo.activeCheckSet(card.id)).toBeDefined()
    expect(repo.listBank(card.id)).toHaveLength(1)
  })

  it('move rejects the deck itself as target', () => {
    const { repo, chem } = seeded()
    expect(() => repo.deleteDeck(chem.id, { mode: 'move', to: chem.id })).toThrow(/another/)
  })

  it('delete_cards removes the cards and all their history in one go', () => {
    const { repo, chem, card } = seeded()
    repo.deleteDeck(chem.id, { mode: 'delete_cards' })
    expect(repo.getDeck(chem.id)).toBeUndefined()
    expect(repo.getCard(card.id)).toBeUndefined()
    expect(repo.listCheckSets(card.id)).toHaveLength(0)
    expect(repo.listBank(card.id)).toHaveLength(0)
  })

  it('deckStats counts cards and due ready cards per deck', () => {
    const { repo, chem, bio, card } = seeded()
    repo.setCardStatus(card.id, 'ready')
    expect(repo.deckStats('2026-01-06T00:00:00.000Z')).toEqual({ [chem.id]: { cards: 1, due: 1 }, [bio.id]: { cards: 0, due: 0 } })
  })
})

describe('nested decks', () => {
  const at = '2026-01-06T00:00:00.000Z'
  function dueCard(repo: Repo, deckId: string, due = true) {
    const c = repo.createCard(deckId, 'q', 'a', { status: 'ready' })
    repo.setFsrsState(c.id, { s: 1 }, due ? '2026-01-05T00:00:00.000Z' : '2026-02-01T00:00:00.000Z')
    return c
  }

  it('names are unique per parent, and the clash message names the parent', () => {
    const repo = memoryRepo()
    const solar = repo.createDeck('Solar System')
    const exo = repo.createDeck('Exoplanets')
    const planets = repo.createDeck('Planets', solar.id)
    expect(planets.parent_id).toBe(solar.id)
    expect(repo.createDeck('Planets', exo.id).parent_id).toBe(exo.id)
    expect(() => repo.createDeck(' planets ', solar.id)).toThrow('A deck named “Planets” already exists in Solar System')
    // A top-level "Planets" is a different sibling set.
    expect(repo.createDeck('Planets').parent_id).toBeNull()
    expect(repo.listDecks()).toHaveLength(5)
  })

  it('the index enforces per-parent uniqueness, top-level decks included', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    repo.createDeck('X', a.id)
    const ins = repo.db.prepare('INSERT INTO decks (id, name, created_at, parent_id) VALUES (?, ?, ?, ?)')
    expect(() => ins.run('x1', ' x', 'now', a.id)).toThrow(/UNIQUE/)
    expect(() => ins.run('x2', 'a ', 'now', null)).toThrow(/UNIQUE/)
    expect(() => ins.run('x3', 'X', 'now', null)).not.toThrow()
  })

  it('rejects an unknown parent', () => {
    const repo = memoryRepo()
    expect(() => repo.createDeck('Orphan', 'missing')).toThrow(/no longer exists/)
    expect(repo.listDecks()).toHaveLength(0)
  })

  it('rename checks only siblings and names the parent', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    repo.createDeck('Moons', a.id)
    const b = repo.createDeck('B', a.id)
    repo.createDeck('Top')
    expect(repo.renameDeck(b.id, 'Top').name).toBe('Top')
    expect(() => repo.renameDeck(b.id, 'moons')).toThrow('A deck named “Moons” already exists in A')
  })

  it('moving B under A sets the parent, path and roll-up counts', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B')
    dueCard(repo, a.id)
    dueCard(repo, b.id)
    dueCard(repo, b.id, false)
    repo.createCard(b.id, 'q', 'a') // queued: counts as a card, never due
    expect(repo.moveDeck(b.id, a.id).parent_id).toBe(a.id)
    expect(repo.getDeck(b.id)!.parent_id).toBe(a.id)
    expect(repo.deckPath(b.id)).toBe('A / B')
    expect(repo.deckStats(at)).toEqual({ [a.id]: { cards: 4, due: 2 }, [b.id]: { cards: 3, due: 1 } })
    expect(repo.moveDeck(b.id, null).parent_id).toBeNull()
    expect(repo.deckStats(at)[a.id]).toEqual({ cards: 1, due: 1 })
  })

  it('descendants and paths cover every depth', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const c = repo.createDeck('C', b.id)
    const other = repo.createDeck('Other')
    expect(new Set(repo.descendants([a.id]))).toEqual(new Set([a.id, b.id, c.id]))
    expect(new Set(repo.descendants([b.id, c.id, other.id]))).toEqual(new Set([b.id, c.id, other.id]))
    expect(repo.descendants([])).toEqual([])
    expect(repo.deckPath(c.id)).toBe('A / B / C')
    dueCard(repo, c.id)
    expect(repo.deckStats(at)[a.id]).toEqual({ cards: 1, due: 1 })
  })

  it('refuses to move a deck inside itself or a descendant, changing nothing', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const c = repo.createDeck('C', b.id)
    const before = repo.listDecks()
    expect(() => repo.moveDeck(a.id, c.id)).toThrow(/can.t move a deck inside itself/i)
    expect(() => repo.moveDeck(a.id, a.id)).toThrow(/can.t move a deck inside itself/i)
    expect(repo.listDecks()).toEqual(before)
  })

  it('refuses a move onto a sibling’s name or an unknown parent', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    repo.createDeck('b', a.id)
    const b = repo.createDeck('B')
    expect(() => repo.moveDeck(b.id, a.id)).toThrow('A deck named “b” already exists in A')
    expect(() => repo.moveDeck(b.id, 'missing')).toThrow(/no longer exists/)
    expect(repo.getDeck(b.id)!.parent_id).toBeNull()
  })

  it('migration 5 makes every existing deck top-level with names and cards unchanged', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id < 5))
    const v4 = new Repo(db)
    const ins = db.prepare('INSERT INTO decks (id, name, created_at) VALUES (?, ?, ?)')
    ins.run('bio', 'Biology', '2026-01-01')
    ins.run('chem', 'Chemistry', '2026-01-02')
    db.prepare("INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at) VALUES ('c1', 'bio', 'q1', 'a1', 'ready', 't', 't')").run()
    db.prepare("INSERT INTO cards (id, deck_id, question, answer, status, created_at, updated_at) VALUES ('c2', 'bio', 'q2', 'a2', 'ready', 't', 't')").run()
    migrate(db)
    const decks = db.prepare('SELECT id, name, parent_id FROM decks ORDER BY id').all()
    expect(decks).toEqual([
      { id: 'bio', name: 'Biology', parent_id: null },
      { id: 'chem', name: 'Chemistry', parent_id: null }
    ])
    expect(v4.listCards('bio').map((c) => c.question).sort()).toEqual(['q1', 'q2'])
    expect(() => v4.createDeck('biology')).toThrow('A deck named “Biology” already exists')
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'decks_name_unique'").get()).toBeUndefined()
  })
})

describe('deleting a deck with subdecks', () => {
  /** A > B > C, each with one card that has history, plus a top-level D. */
  function tree() {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const c = repo.createDeck('C', b.id)
    const d = repo.createDeck('D')
    const card = (deckId: string) => {
      const k = repo.createCard(deckId, `q ${deckId}`, 'a')
      const cs = repo.insertCheckSet({ card_id: k.id, parent_id: null, author: 'generator', fix_type: null, prompt_version: 'p', json: sampleCheckSet() })
      repo.setActiveCheckSet(k.id, cs.id)
      repo.setFsrsState(k.id, { s: 1 }, '2026-01-05T00:00:00.000Z')
      repo.addBankEntry(k.id, 'an answer', 'correct', 'appeal')
      return k
    }
    return { repo, a, b, c, d, cardA: card(a.id), cardB: card(b.id), cardC: card(c.id) }
  }

  it('refuses without a mode and changes nothing', () => {
    const { repo, a } = tree()
    const before = repo.listDecks()
    expect(() => repo.deleteDeck(a.id)).toThrow(/subdecks/)
    expect(repo.listDecks()).toEqual(before)
  })

  it('move: A’s cards go to D, B moves up to the top level untouched, A is gone', () => {
    const { repo, a, b, c, d, cardA, cardB, cardC } = tree()
    repo.deleteDeck(a.id, { mode: 'move', to: d.id })
    expect(repo.getDeck(a.id)).toBeUndefined()
    expect(repo.getCard(cardA.id)!.deck_id).toBe(d.id)
    expect(repo.getFsrsState(cardA.id)!.due_at).toBe('2026-01-05T00:00:00.000Z')
    expect(repo.getDeck(b.id)).toMatchObject({ name: 'B', parent_id: null })
    expect(repo.getDeck(c.id)!.parent_id).toBe(b.id)
    expect(repo.deckPath(c.id)).toBe('B / C')
    expect(repo.getCard(cardB.id)!.deck_id).toBe(b.id)
    expect(repo.getCard(cardC.id)!.deck_id).toBe(c.id)
  })

  it('move lifts subdecks to the deleted deck’s own parent', () => {
    const { repo, a, b, c, d } = tree()
    repo.deleteDeck(b.id, { mode: 'move', to: d.id })
    expect(repo.getDeck(c.id)!.parent_id).toBe(a.id)
    expect(repo.deckPath(c.id)).toBe('A / C')
  })

  it('delete_cards removes A, B, C and all their cards with history', () => {
    const { repo, a, b, c, d, cardA, cardB, cardC } = tree()
    repo.deleteDeck(a.id, { mode: 'delete_cards' })
    for (const x of [a, b, c]) expect(repo.getDeck(x.id)).toBeUndefined()
    for (const k of [cardA, cardB, cardC]) {
      expect(repo.getCard(k.id)).toBeUndefined()
      expect(repo.listCheckSets(k.id)).toHaveLength(0)
      expect(repo.listBank(k.id)).toHaveLength(0)
    }
    expect(repo.listDecks().map((x) => x.id)).toEqual([d.id])
  })

  it('a lifted subdeck that clashes with a sibling name becomes "B (2)", then "(3)"', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const sub = repo.createDeck('B', a.id)
    repo.createDeck('b')
    repo.deleteDeck(a.id, { mode: 'move' })
    expect(repo.getDeck(sub.id)).toMatchObject({ name: 'B (2)', parent_id: null })

    const x = repo.createDeck('X')
    const sub2 = repo.createDeck('B', x.id)
    repo.deleteDeck(x.id, { mode: 'move' })
    expect(repo.getDeck(sub2.id)!.name).toBe('B (3)')
  })

  it('a subdeck named like the deleted deck keeps its name', () => {
    const repo = memoryRepo()
    const a = repo.createDeck('A')
    const sub = repo.createDeck('a', a.id)
    repo.deleteDeck(a.id, { mode: 'move' })
    expect(repo.getDeck(sub.id)).toMatchObject({ name: 'a', parent_id: null })
  })

  it('move rejects a target inside the subtree and changes nothing', () => {
    const { repo, a, b, c, cardA } = tree()
    const before = repo.listDecks()
    for (const to of [a.id, b.id, c.id]) expect(() => repo.deleteDeck(a.id, { mode: 'move', to })).toThrow(/outside|another/)
    expect(repo.listDecks()).toEqual(before)
    expect(repo.getCard(cardA.id)!.deck_id).toBe(a.id)
  })

  it('move needs a target only when the deck has cards of its own', () => {
    const { repo, a, b } = tree()
    expect(() => repo.deleteDeck(a.id, { mode: 'move' })).toThrow(/another existing deck/)
    const empty = repo.createDeck('E')
    const sub = repo.createDeck('F', empty.id)
    repo.deleteDeck(empty.id, { mode: 'move' })
    expect(repo.getDeck(empty.id)).toBeUndefined()
    expect(repo.getDeck(sub.id)!.parent_id).toBeNull()
    expect(repo.getDeck(b.id)!.parent_id).toBe(a.id)
  })

  it('a failure part-way rolls everything back', () => {
    const { repo, a, b, cardA } = tree()
    const before = repo.listDecks()
    expect(() => repo.deleteDeck(a.id, { mode: 'move', to: 'missing' })).toThrow()
    // Force a failure after the cards have moved and the subdecks have been lifted.
    const d = repo.createDeck('Target')
    const prepare = repo.db.prepare.bind(repo.db)
    const spy = vi.spyOn(repo.db, 'prepare').mockImplementation(((sql: string) => {
      if (sql.startsWith('DELETE FROM decks')) throw new Error('boom')
      return prepare(sql)
    }) as typeof repo.db.prepare)
    expect(() => repo.deleteDeck(a.id, { mode: 'move', to: d.id })).toThrow('boom')
    spy.mockRestore()
    expect(repo.listDecks().filter((x) => x.id !== d.id)).toEqual(before)
    expect(repo.getCard(cardA.id)!.deck_id).toBe(a.id)
    expect(repo.getDeck(b.id)!.parent_id).toBe(a.id)
  })
})

describe('moving and duplicating cards', () => {
  function setup() {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const enqueue = vi.fn((cardId: string) => repo.setCardStatus(cardId, 'queued'))
    const changes: (string | null)[] = []
    const cards = new CardService(
      repo,
      { enqueue } as unknown as GenerationQueue,
      {} as MarkingService,
      scheduler,
      (id) => changes.push(id)
    )
    const profile = repo.saveMarkerProfile('jev', 'fake-1', {
      mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
    } as never)
    const chem = repo.createDeck('Chemistry')
    const bio = repo.createDeck('Biology')
    return { repo, scheduler, cards, enqueue, changes, profile, chem, bio }
  }

  /** A ready card with two check versions, 4 bank entries, a mark, an appeal and two reviews. */
  function historyCard(s: ReturnType<typeof setup>, deckId: string, q = 'q') {
    const { repo, scheduler, profile } = s
    const card = repo.createCard(deckId, q, 'a', { status: 'ready' })
    const v1 = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', prompt_version: 'p1', json: sampleCheckSet() })
    const v2 = repo.insertCheckSet({ card_id: card.id, parent_id: v1.id, author: 'user', fix_type: 'paraphrase_rejected', json: { ...sampleCheckSet(), off_target: [] }, saved_anyway: true })
    repo.setMarkability(v2.id, true, { passed: true, entries: [] })
    repo.setActiveCheckSet(card.id, v2.id)
    repo.addBankEntry(card.id, 'seed ok', 'correct', 'seeded')
    repo.addBankEntry(card.id, 'seed bad', 'wrong', 'seeded')
    repo.addBankEntry(card.id, 'mine', 'correct', 'user')
    repo.addBankEntry(card.id, 'appealed', 'wrong', 'appeal')
    scheduler.ensureScheduled(card.id, new Date('2026-01-01T00:00:00Z'))
    const mark = repo.insertMark({ card_id: card.id, check_set_id: v2.id, marker_profile_id: profile.id, learner_answer: 'x', results: {}, verdict: 'wrong', subtype: null as never, reason: 'r' })
    repo.createAppeal(mark.id, v2.id)
    scheduler.apply(card.id, 1, 'auto', mark.id, new Date('2026-01-02T00:00:00Z'))
    scheduler.apply(card.id, 3, 'manual', null, new Date('2026-01-03T00:00:00Z'))
    return repo.getCard(card.id)!
  }

  const snapshot = (repo: ReturnType<typeof memoryRepo>, cardId: string) => ({
    fsrs: repo.getFsrsState(cardId),
    log: repo.listReviewLog(cardId, true),
    versions: repo.listCheckSets(cardId),
    active: repo.getCard(cardId)!.active_check_set_id,
    marks: repo.listMarks(cardId),
    appeals: repo.listAppealsForCard(cardId),
    bank: repo.listBank(cardId)
  })

  it('moves 3 cards with review history to another deck, keeping schedule, log and check versions', () => {
    const s = setup()
    const ids = ['q1', 'q2', 'q3'].map((q) => historyCard(s, s.chem.id, q).id)
    const before = ids.map((c) => snapshot(s.repo, c))
    s.cards.move(ids, s.bio.id)
    expect(s.repo.listCards(s.bio.id).map((c) => c.id).sort()).toEqual([...ids].sort())
    expect(s.repo.listCards(s.chem.id)).toHaveLength(0)
    expect(ids.map((c) => snapshot(s.repo, c))).toEqual(before)
    expect(before[0].log).toHaveLength(2)
    expect(s.changes).toContain(null)
  })

  it('a move to a nonexistent deck fails and no card changes', () => {
    const s = setup()
    const ids = ['q1', 'q2'].map((q) => historyCard(s, s.chem.id, q).id)
    const before = ids.map((c) => s.repo.getCard(c))
    expect(() => s.cards.move(ids, 'no-such-deck')).toThrow(/no longer exists/)
    expect(ids.map((c) => s.repo.getCard(c))).toEqual(before)
  })

  it('a move naming a deleted card fails and moves none of the others', () => {
    const s = setup()
    const a = historyCard(s, s.chem.id)
    expect(() => s.repo.moveCards([a.id, 'gone'], s.bio.id)).toThrow(/no longer exist/)
    expect(s.repo.getCard(a.id)!.deck_id).toBe(s.chem.id)
  })

  it('duplicates a ready card with its active checks and bank, due now, without marks or log', () => {
    const s = setup()
    const src = historyCard(s, s.chem.id)
    s.repo.setManualMarking(src.id, true)
    const srcBefore = snapshot(s.repo, src.id)
    const t0 = Date.now()
    const copy = s.cards.duplicate(src.id, s.bio.id)
    const t1 = Date.now()

    expect(copy.id).not.toBe(src.id)
    expect(copy).toMatchObject({ deck_id: s.bio.id, question: src.question, answer: src.answer, status: 'ready', manual_marking: true })
    const versions = s.repo.listCheckSets(copy.id)
    expect(versions).toHaveLength(1)
    const active = s.repo.activeCheckSet(copy.id)!
    const srcActive = s.repo.activeCheckSet(src.id)!
    expect(active.version).toBe(1)
    expect(active.parent_id).toBeNull()
    const pick = (r: typeof active) => ({ json: r.json, author: r.author, fix_type: r.fix_type, prompt_version: r.prompt_version, markability_passed: r.markability_passed, markability: r.markability, saved_anyway: r.saved_anyway })
    expect(pick(active)).toEqual(pick(srcActive))

    const bank = s.repo.listBank(copy.id)
    expect(bank).toHaveLength(4)
    expect(bank.map(({ answer, expected_verdict, source }) => ({ answer, expected_verdict, source }))).toEqual(
      s.repo.listBank(src.id).map(({ answer, expected_verdict, source }) => ({ answer, expected_verdict, source }))
    )

    const due = Date.parse(s.repo.getFsrsState(copy.id)!.due_at)
    expect(due).toBeGreaterThanOrEqual(t0 - 1000)
    expect(due).toBeLessThanOrEqual(t1)
    expect((s.repo.getFsrsState(copy.id)!.state as { reps: number }).reps).toBe(0)
    expect(s.repo.dueCards([s.bio.id], new Date().toISOString()).map((d) => d.card.id)).toEqual([copy.id])
    expect(s.repo.listMarks(copy.id)).toEqual([])
    expect(s.repo.listReviewLog(copy.id, true)).toEqual([])
    expect(s.repo.listAppealsForCard(copy.id)).toEqual([])
    expect(s.repo.openRepairSession(copy.id)).toBeUndefined()

    expect(snapshot(s.repo, src.id)).toEqual(srcBefore)
    expect(s.repo.getCard(src.id)!.deck_id).toBe(s.chem.id)
    expect(s.enqueue).not.toHaveBeenCalled()
    expect(s.changes).toContain(copy.id)
  })

  it('copies status and reason of a card that needs attention, without a schedule if it had none', () => {
    const s = setup()
    const src = s.repo.createCard(s.chem.id, 'q', 'a', { status: 'needs_attention' })
    s.repo.setCardStatus(src.id, 'needs_attention', 'A correct answer worded differently failed check kp2')
    const copy = s.cards.duplicate(src.id, s.chem.id)
    expect(copy).toMatchObject({ status: 'needs_attention', status_reason: 'A correct answer worded differently failed check kp2', active_check_set_id: null })
    expect(s.repo.getFsrsState(copy.id)).toBeUndefined()
  })

  it('a card still generating is copied as queued and joins the generation queue', () => {
    const s = setup()
    const src = s.repo.createCard(s.chem.id, 'q', 'a', { status: 'generating' })
    const copy = s.cards.duplicate(src.id, s.bio.id)
    expect(copy.status).toBe('queued')
    expect(s.enqueue).toHaveBeenCalledWith(copy.id)
    expect(s.repo.getCard(src.id)!.status).toBe('generating')
  })

  it('duplicates a multiple-choice card as ready with its options and a fresh schedule, never queued', () => {
    const s = setup()
    const mcq = { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 }
    const src = s.repo.createMcqCard(s.chem.id, 'Largest planet?', mcq)
    s.scheduler.ensureScheduled(src.id, new Date('2026-01-01T00:00:00Z'))
    s.scheduler.apply(src.id, 3, 'manual', null, new Date('2026-01-02T00:00:00Z'))
    const t0 = Date.now()
    const copy = s.cards.duplicate(src.id, s.bio.id)
    expect(copy).toMatchObject({ deck_id: s.bio.id, kind: 'mcq', mcq, question: 'Largest planet?', answer: src.answer, status: 'ready' })
    expect(s.enqueue).not.toHaveBeenCalled()
    const f = s.repo.getFsrsState(copy.id)!
    expect(Date.parse(f.due_at)).toBeGreaterThanOrEqual(t0 - 1000)
    expect((f.state as { reps: number }).reps).toBe(0)
    expect(s.repo.listReviewLog(copy.id, true)).toEqual([])
    expect(s.repo.getCard(src.id)!.mcq).toEqual(mcq)
  })

  it('duplicating into a nonexistent deck fails and creates nothing', () => {
    const s = setup()
    const src = historyCard(s, s.chem.id)
    expect(() => s.cards.duplicate(src.id, 'no-such-deck')).toThrow(/no longer exists/)
    expect(s.repo.listCards()).toHaveLength(1)
  })

  it('duplicating a card that no longer exists fails with a readable sentence and creates nothing', () => {
    const s = setup()
    historyCard(s, s.chem.id)
    expect(() => s.cards.duplicate('gone', s.bio.id)).toThrow('This card no longer exists, so it can’t be duplicated')
    expect(s.repo.listCards()).toHaveLength(1)
  })

  it('moving cards to the deck they are already in keeps them there with history unchanged', () => {
    const s = setup()
    const ids = ['q1', 'q2'].map((q) => historyCard(s, s.chem.id, q).id)
    const before = ids.map((c) => snapshot(s.repo, c))
    s.cards.move(ids, s.chem.id)
    expect(ids.map((c) => s.repo.getCard(c)!.deck_id)).toEqual([s.chem.id, s.chem.id])
    expect(ids.map((c) => snapshot(s.repo, c))).toEqual(before)
  })
})

describe('deck daily limits', () => {
  it('migration 16 adds empty overrides to existing decks, and a lower id arriving after it still runs', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id <= 13))
    db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('bio', 'Biology', '2026-01-01')").run()
    // 16 lands before 14 (ids are fixed per change, not by arrival).
    migrate(db, MIGRATIONS.filter((m) => m.id !== 14))
    expect(new Repo(db).getDeck('bio')).toMatchObject({ new_per_day: null, reviews_per_day: null })
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'review_log_reviewed_at'").get()).toBeTruthy()
    migrate(db)
    const cols = (db.prepare('PRAGMA table_info(review_log)').all() as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('undone_at')
  })

  it('sets and clears overrides, refusing values outside 0–9999', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Bio')
    expect(repo.getDeck(bio.id)).toMatchObject({ new_per_day: null, reviews_per_day: null })
    expect(repo.setDeckLimits(bio.id, { newPerDay: 5, reviewsPerDay: 0 })).toMatchObject({ new_per_day: 5, reviews_per_day: 0 })
    expect(() => repo.setDeckLimits(bio.id, { newPerDay: -1, reviewsPerDay: null })).toThrow(/0 to 9999/)
    expect(() => repo.setDeckLimits(bio.id, { newPerDay: 10000, reviewsPerDay: null })).toThrow(/0 to 9999/)
    expect(() => repo.setDeckLimits(bio.id, { newPerDay: 1.5, reviewsPerDay: null })).toThrow(/whole numbers/)
    expect(repo.getDeck(bio.id)).toMatchObject({ new_per_day: 5, reviews_per_day: 0 })
    expect(repo.setDeckLimits(bio.id, { newPerDay: null, reviewsPerDay: null })).toMatchObject({ new_per_day: null, reviews_per_day: null })
    expect(() => repo.setDeckLimits('nope', { newPerDay: 1, reviewsPerDay: 1 })).toThrow(/No such deck/)
  })
})

describe('deck desired retention', () => {
  it('migration 17 gives existing decks no override', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id <= 16))
    db.prepare("INSERT INTO decks (id, name, created_at) VALUES ('bio', 'Biology', '2026-01-01')").run()
    migrate(db)
    expect(new Repo(db).getDeck('bio')).toMatchObject({ desired_retention: null })
  })

  it('sets and clears an override, refusing values outside 0.70–0.97 and missing decks', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Bio')
    expect(repo.setDeckRetention(bio.id, 0.8)).toMatchObject({ desired_retention: 0.8 })
    for (const bad of [0.5, 0.69, 0.98, 1, Number.NaN]) expect(() => repo.setDeckRetention(bio.id, bad)).toThrow(/0.7 to 0.97/)
    expect(repo.getDeck(bio.id)!.desired_retention).toBe(0.8)
    expect(repo.setDeckRetention(bio.id, 0.7)).toMatchObject({ desired_retention: 0.7 })
    expect(repo.setDeckRetention(bio.id, 0.97)).toMatchObject({ desired_retention: 0.97 })
    expect(repo.setDeckRetention(bio.id, null)).toMatchObject({ desired_retention: null })
    expect(() => repo.setDeckRetention('nope', 0.9)).toThrow(/No such deck/)
  })

  it("a card takes its own deck's override, else the nearest ancestor's, else none", () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    const dna = repo.createDeck('DNA', cell.id)
    const card = repo.createCard(dna.id, 'q', 'a')
    expect(repo.deckRetentionForCard(card.id)).toBeNull()
    repo.setDeckRetention(bio.id, 0.8)
    expect(repo.deckRetentionForCard(card.id)).toBe(0.8)
    repo.setDeckRetention(cell.id, 0.95)
    expect(repo.deckRetentionForCard(card.id)).toBe(0.95)
    repo.setDeckRetention(dna.id, 0.75)
    expect(repo.deckRetentionForCard(card.id)).toBe(0.75)
    const other = repo.createDeck('Other')
    repo.moveCards([card.id], other.id)
    expect(repo.deckRetentionForCard(card.id)).toBeNull()
    expect(repo.deckRetentionForCard('missing')).toBeNull()
  })

  it("resolves a deck's nearest override with the deck that sets it, and what it inherits without its own", () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    const dna = repo.createDeck('DNA', cell.id)
    expect(repo.deckRetention(dna.id)).toBeNull()
    expect(repo.inheritedRetention(dna.id)).toBeNull()
    repo.setDeckRetention(bio.id, 0.8)
    expect(repo.deckRetention(dna.id)).toEqual({ value: 0.8, deckId: bio.id })
    expect(repo.inheritedRetention(cell.id)).toEqual({ value: 0.8, deckId: bio.id })
    // A deck's own override is not what it inherits.
    expect(repo.deckRetention(bio.id)).toEqual({ value: 0.8, deckId: bio.id })
    expect(repo.inheritedRetention(bio.id)).toBeNull()
    repo.setDeckRetention(cell.id, 0.95)
    repo.setDeckRetention(dna.id, 0.75)
    expect(repo.inheritedRetention(dna.id)).toEqual({ value: 0.95, deckId: cell.id })
    expect(repo.deckRetention('missing')).toBeNull()
    expect(() => repo.inheritedRetention('missing')).toThrow(/No such deck/)
  })
})
