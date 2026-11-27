import { randomUUID } from 'node:crypto'
import type { CheckSet } from '@shared/checkSet'
import type {
  AppealProposal,
  AppealRow,
  Author,
  BankEntry,
  BankSource,
  CalibrationReport,
  Card,
  CardKind,
  CardSearchHit,
  CardSearchResults,
  CardStatus,
  FixingKind,
  SuspendReason,
  ChatMessage,
  CheckResult,
  CheckSetRow,
  Deck,
  DeckState,
  ExamDeck,
  FixType,
  Grade,
  MarkerKind,
  McqOptions,
  MarkerProfile,
  MarkRow,
  Note,
  NoteDetail,
  NoteFields,
  NoteKind,
  RatingSource,
  RegressionResult,
  RepairAction,
  RepairOption,
  RepairSession,
  ReviewLogRow,
  Verdict,
  VerdictSubtype
} from '@shared/types'
import { sortTags, tagKey, type TagCount } from '@shared/tags'
import { DAILY_LIMIT_MAX, DECK_STATES, FIX_UNFINISHED_REASON, RETENTION_MAX, RETENTION_MIN, type DeckLimitOverrides } from '@shared/types'
import type { DB } from './connection'

const now = () => new Date().toISOString()
const id = () => randomUUID()
const bool = (v: unknown) => v === 1 || v === true

/**
 * Card columns a duplicate copies from its source: everything describing the card itself.
 * Ids, deck, active check set and timestamps are set by duplicateCard; add new content columns here.
 * Never add the fixing marker (fixing, fixing_since): a copy is not being fixed.
 * Never add the note columns (note_id, note_ord): a copy is a standalone card.
 */
const CARD_COPY_COLUMNS = ['question', 'answer', 'status', 'status_reason', 'manual_marking', 'kind', 'options_json'] as const

/** Escapes LIKE's wildcards (and the escape character itself) so the text matches literally with ESCAPE '\'. */
export const likeEscape = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`)
/** Lower-cases ASCII letters only, as SQLite's LIKE compares them. */
const asciiLower = (text: string) => text.replace(/[A-Z]/g, (c) => c.toLowerCase())

/** Deck states by strictness: index 0 (active) < 1 (inactive) < 2 (archived). */
const STATE_RANKS: readonly DeckState[] = ['active', 'inactive', 'archived']
const ARCHIVED_RANK = 2
/**
 * The due-card filter, in one place so every due query agrees (cards `c` joined to their schedule `f`). A card can
 * be studied when it is ready and not suspended; it is due at its schedule's due date or when its burial ends,
 * whichever is later (a NULL burial compares NULL, so the schedule wins). `DUE_BY` takes the cutoff as a parameter.
 */
const STUDYABLE = `c.status = 'ready' AND c.suspended IS NULL`
const EFFECTIVE_DUE = `(CASE WHEN c.buried_until > f.due_at THEN c.buried_until ELSE f.due_at END)`
const DUE_BY = `${STUDYABLE} AND ${EFFECTIVE_DUE} <= ?`
/** A card's lapses by its live schedule, for cards aliased `alias` (NULL without a schedule; `card()` maps it to 0). */
const lapsesOf = (alias: string) => `(SELECT json_extract(lf.state_json, '$.lapses') FROM fsrs_cards lf WHERE lf.card_id = ${alias}.id) AS lapses`
/** A card's tags as a JSON array, for cards aliased `alias` (`card()` parses and sorts it into `Card.tags`). */
const tagsOf = (alias: string) => `(SELECT json_group_array(tg.tag) FROM card_tags tg WHERE tg.card_id = ${alias}.id) AS tags_json`
/** The kind of the card's note (NULL for a standalone card), for `card()`. */
const noteKindOf = (alias: string) => `(SELECT nk.kind FROM notes nk WHERE nk.id = ${alias}.note_id) AS note_kind`
const rank = (col: string) => `CASE ${col} WHEN 'archived' THEN 2 WHEN 'inactive' THEN 1 ELSE 0 END`
/**
 * CTEs (for a `WITH RECURSIVE` clause) defining `eff(id, rank)`: each deck's effective state rank, the strictest
 * of its own and its ancestors'. Decks with a missing parent count as top-level; decks on a corrupt parent cycle
 * (unreachable from the top level) fall back to their own state.
 */
const EFFECTIVE_CTE = `
  eff_walk(id, rank) AS (
    SELECT id, ${rank('state')} FROM decks WHERE parent_id IS NULL OR parent_id NOT IN (SELECT id FROM decks)
    UNION SELECT d.id, max(w.rank, ${rank('d.state')}) FROM decks d JOIN eff_walk w ON d.parent_id = w.id
  ),
  eff(id, rank) AS (
    SELECT d.id, coalesce((SELECT max(w.rank) FROM eff_walk w WHERE w.id = d.id), ${rank('d.state')}) FROM decks d
  )`

/** One exam question as stored when the exam starts (a snapshot of the card). */
export interface ExamQuestionInput {
  card_id: string
  kind: CardKind
  question: string
  /** Free text: the card's answer; multiple choice: the correct option's text. */
  answer_key: string
  /** Free text only: the check set active at the start, which marks the answer. */
  check_set_id: string | null
  mcq: McqOptions | null
  /** Multiple choice only: the display order for this exam. */
  choices: string[] | null
}

export interface ExamSessionRow {
  id: string
  decks: ExamDeck[]
  size: number
  time_limit_ms: number | null
  started_at: string
  finished_at: string | null
  score: number | null
}

export interface ExamAnswerRow extends ExamQuestionInput {
  exam_id: string
  position: number
  answer: string | null
  /** Null while unanswered, and for a saved answer until it is marked at submit. */
  verdict: Verdict | null
  reason: string | null
  answer_ms: number | null
  answered_at: string | null
  /** "Come back to this". */
  flagged: boolean
  /** Why marking this saved answer last failed; null once marked or never tried. */
  mark_error: string | null
  /** Free text: each check's probability and band from the mark; null for multiple choice and older rows. */
  results: Record<string, CheckResult> | null
  /** The verdict before an appeal changed it; null when no appeal did. */
  adjusted_from: Verdict | null
}

/** `to` is required for `move` only when the deck has cards of its own. */
export type DeckDeleteMode = { mode: 'move'; to?: string } | { mode: 'delete_cards' }

export class DeckNameTaken extends Error {
  /** `parent` is the parent deck's path, or undefined for a top-level clash; `archived` when the existing deck is effectively archived (so hidden from most lists). */
  constructor(
    readonly existing: string,
    readonly parent?: string,
    readonly archived = false
  ) {
    super(`A deck named “${existing}” already exists${parent ? ` in ${parent}` : ''}${archived ? ' (archived)' : ''}`)
  }
}

/** Repository over the SQLite schema. All JSON columns are (de)serialized here. */
export class Repo {
  constructor(readonly db: DB) {}

  tx<T>(fn: () => T): T {
    return this.db.transaction(fn)()
  }

  // ---------- decks ----------
  /** Trims and checks a name against the decks under `parentId` (null = top level), ignoring `exceptId`. */
  private deckName(name: string, parentId: string | null, exceptId?: string): string {
    const n = name.trim()
    if (!n) throw new Error('Deck name can’t be blank')
    const clash = this.db
      .prepare("SELECT id, name FROM decks WHERE coalesce(parent_id, '') = ? AND lower(trim(name)) = lower(?) AND id IS NOT ?")
      .get(parentId ?? '', n, exceptId ?? null) as { id: string; name: string } | undefined
    if (clash) throw new DeckNameTaken(clash.name, this.parentLabel(parentId), this.getDeck(clash.id)?.effective_state === 'archived')
    return n
  }
  private parentLabel(parentId: string | null): string | undefined {
    return parentId ? this.deckPath(parentId) : undefined
  }
  private uniqueWrite(name: string, parentId: string | null, fn: () => void): void {
    try {
      fn()
    } catch (e) {
      if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') throw new DeckNameTaken(name, this.parentLabel(parentId))
      throw e
    }
  }
  /** Creates a deck at the top level, or under `parentId`. */
  createDeck(name: string, parentId: string | null = null): Deck {
    if (parentId && !this.getDeck(parentId)) throw new Error('The parent deck no longer exists')
    const d = { id: id(), name: this.deckName(name, parentId), created_at: now(), parent_id: parentId }
    this.uniqueWrite(d.name, parentId, () =>
      this.db.prepare('INSERT INTO decks (id, name, created_at, parent_id) VALUES (@id, @name, @created_at, @parent_id)').run(d)
    )
    return this.getDeck(d.id)!
  }
  private deck(r: any): Deck {
    const { eff_rank, ...rest } = r
    return { ...rest, effective_state: STATE_RANKS[eff_rank] ?? rest.state }
  }
  /** Decks by name, with their effective states. Effectively archived decks are left out unless `includeArchived`. */
  listDecks(opts: { includeArchived?: boolean } = {}): Deck[] {
    const where = opts.includeArchived ? '' : `WHERE e.rank < ${ARCHIVED_RANK}`
    return this.db
      .prepare(`WITH RECURSIVE ${EFFECTIVE_CTE} SELECT d.*, e.rank AS eff_rank FROM decks d JOIN eff e ON e.id = d.id ${where} ORDER BY d.name COLLATE NOCASE`)
      .all()
      .map((r) => this.deck(r))
  }
  /** Sets a deck's own state; its subdecks keep theirs (their effective states follow). */
  setDeckState(deckId: string, state: DeckState): Deck {
    if (!DECK_STATES.includes(state)) throw new Error(`Unknown deck state: ${state}`)
    if (!this.getDeck(deckId)) throw new Error('No such deck')
    this.db.prepare('UPDATE decks SET state = ? WHERE id = ?').run(state, deckId)
    return this.getDeck(deckId)!
  }
  /** Sets or clears (null) a deck's daily limit overrides; each must be a whole number from 0 to DAILY_LIMIT_MAX. */
  setDeckLimits(deckId: string, limits: DeckLimitOverrides): Deck {
    for (const v of [limits.newPerDay, limits.reviewsPerDay])
      if (v !== null && (!Number.isInteger(v) || v < 0 || v > DAILY_LIMIT_MAX))
        throw new Error(`Daily limits must be whole numbers from 0 to ${DAILY_LIMIT_MAX}`)
    if (!this.getDeck(deckId)) throw new Error('No such deck')
    this.db.prepare('UPDATE decks SET new_per_day = ?, reviews_per_day = ? WHERE id = ?').run(limits.newPerDay, limits.reviewsPerDay, deckId)
    return this.getDeck(deckId)!
  }
  /** Sets or clears (null) a deck's desired retention override, from RETENTION_MIN to RETENTION_MAX. */
  setDeckRetention(deckId: string, value: number | null): Deck {
    if (value !== null && !(Number.isFinite(value) && value >= RETENTION_MIN && value <= RETENTION_MAX))
      throw new Error(`Desired retention must be from ${RETENTION_MIN} to ${RETENTION_MAX}`)
    if (!this.getDeck(deckId)) throw new Error('No such deck')
    this.db.prepare('UPDATE decks SET desired_retention = ? WHERE id = ?').run(value, deckId)
    return this.getDeck(deckId)!
  }
  /**
   * The desired retention override nearest a deck: its own, else the closest ancestor's, with the deck that sets it;
   * null if none does (the global setting applies). The one place the inheritance rule lives.
   */
  deckRetention(deckId: string): { value: number; deckId: string } | null {
    const r = this.db
      .prepare(
        // depth guards against a corrupt cycle; UNION alone wouldn't, since depth differs per lap.
        `WITH RECURSIVE up(id, parent_id, desired_retention, depth) AS (
           SELECT id, parent_id, desired_retention, 0 FROM decks WHERE id = ?
           UNION ALL
           SELECT d.id, d.parent_id, d.desired_retention, up.depth + 1 FROM decks d JOIN up ON d.id = up.parent_id WHERE up.depth < 100
         )
         SELECT id, desired_retention FROM up WHERE desired_retention IS NOT NULL ORDER BY depth LIMIT 1`
      )
      .get(deckId) as { id: string; desired_retention: number } | undefined
    return r ? { value: r.desired_retention, deckId: r.id } : null
  }
  /** What a deck gets with no override of its own: the nearest ancestor's override, or null (the global setting). */
  inheritedRetention(deckId: string): { value: number; deckId: string } | null {
    const deck = this.getDeck(deckId)
    if (!deck) throw new Error('No such deck')
    return deck.parent_id ? this.deckRetention(deck.parent_id) : null
  }
  /** The desired retention override nearest the card: its deck's, else the closest ancestor's; null if none sets one. */
  deckRetentionForCard(cardId: string): number | null {
    const c = this.db.prepare('SELECT deck_id FROM cards WHERE id = ?').get(cardId) as { deck_id: string } | undefined
    return c ? (this.deckRetention(c.deck_id)?.value ?? null) : null
  }
  /**
   * The decks a study or statistics selection covers. Empty means every effectively active deck. Otherwise each
   * selected deck that isn't effectively archived, plus the subdecks sharing its effective state (an active deck
   * brings its active subdecks, an inactive deck its inactive ones). Unknown ids are dropped.
   */
  studyDecks(selected: string[]): string[] {
    const eff = new Map(this.listDecks({ includeArchived: true }).map((d) => [d.id, d.effective_state]))
    if (!selected.length) return [...eff].filter(([, s]) => s === 'active').map(([deckId]) => deckId)
    const out = new Set<string>()
    for (const deckId of selected) {
      const s = eff.get(deckId)
      if (!s || s === 'archived') continue
      for (const d of this.descendants([deckId])) if (eff.get(d) === s) out.add(d)
    }
    return [...out]
  }
  /** The top-level deck with this name (trimmed, case-insensitive), if any. */
  topLevelDeckNamed(name: string): Deck | undefined {
    const r = this.db
      .prepare('SELECT id FROM decks WHERE parent_id IS NULL AND lower(trim(name)) = lower(trim(?))')
      .get(name) as { id: string } | undefined
    return r ? this.getDeck(r.id) : undefined
  }
  getDeck(deckId: string): Deck | undefined {
    const r = this.db.prepare(`WITH RECURSIVE ${EFFECTIVE_CTE} SELECT d.*, e.rank AS eff_rank FROM decks d JOIN eff e ON e.id = d.id WHERE d.id = ?`).get(deckId)
    return r ? this.deck(r) : undefined
  }
  renameDeck(deckId: string, name: string): Deck {
    const deck = this.getDeck(deckId)
    if (!deck) throw new Error('No such deck')
    const n = this.deckName(name, deck.parent_id, deckId)
    this.uniqueWrite(n, deck.parent_id, () => this.db.prepare('UPDATE decks SET name = ? WHERE id = ?').run(n, deckId))
    return this.getDeck(deckId)!
  }
  /** The given decks and every deck below them, each once. Unknown ids are dropped. */
  descendants(deckIds: string[]): string[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    // UNION (not UNION ALL) also stops on a corrupt cycle.
    const rows = this.db
      .prepare(
        `WITH RECURSIVE sub(id) AS (
           SELECT id FROM decks WHERE id IN (${placeholders})
           UNION SELECT d.id FROM decks d JOIN sub ON d.parent_id = sub.id
         ) SELECT id FROM sub`
      )
      .all(...deckIds) as { id: string }[]
    return rows.map((r) => r.id)
  }
  /** Names from the top-level deck down to this one, joined by " / ". */
  deckPath(deckId: string): string {
    const names: string[] = []
    const seen = new Set<string>()
    for (let d = this.getDeck(deckId); d && !seen.has(d.id); d = d.parent_id ? this.getDeck(d.parent_id) : undefined) {
      seen.add(d.id)
      names.unshift(d.name)
    }
    return names.join(' / ')
  }
  /** Moves a deck (with its subdecks and cards) under `parentId`, or to the top level when null. */
  moveDeck(deckId: string, parentId: string | null): Deck {
    return this.tx(() => {
      const deck = this.getDeck(deckId)
      if (!deck) throw new Error('No such deck')
      if (parentId) {
        if (!this.getDeck(parentId)) throw new Error('The target deck no longer exists')
        if (this.descendants([deckId]).includes(parentId)) throw new Error('Can’t move a deck inside itself or one of its subdecks')
      }
      const n = this.deckName(deck.name, parentId, deckId)
      this.uniqueWrite(n, parentId, () =>
        this.db.prepare('UPDATE decks SET parent_id = ?, name = ? WHERE id = ?').run(parentId, n, deckId)
      )
      return this.getDeck(deckId)!
    })
  }
  /** A name for a deck moving under `parentId`: its own if free there, else "Name (2)", "Name (3)", … */
  private freeDeckName(name: string, parentId: string | null, exceptId: string): string {
    const taken = this.db.prepare("SELECT 1 FROM decks WHERE coalesce(parent_id, '') = ? AND lower(trim(name)) = lower(trim(?)) AND id IS NOT ?")
    let n = name
    for (let i = 2; taken.get(parentId ?? '', n, exceptId); i++) n = `${name} (${i})`
    return n
  }
  /**
   * Deletes a deck. A deck with cards or subdecks needs an explicit mode:
   * - `move`: its own cards move to `to` (outside its subtree; history and schedules untouched), its direct
   *   subdecks move up to its parent (renamed "Name (2)", … on a clash), then the deck is deleted.
   *   `to` may be omitted when the deck has no cards of its own.
   * - `delete_cards`: the deck, every subdeck at any depth and all their cards (with full history) are deleted.
   * Runs in one transaction.
   */
  deleteDeck(deckId: string, opts?: DeckDeleteMode): void {
    this.tx(() => {
      const deck = this.getDeck(deckId)
      if (!deck) throw new Error('No such deck')
      const children = this.db.prepare('SELECT * FROM decks WHERE parent_id = ? ORDER BY name COLLATE NOCASE').all(deckId) as Deck[]
      const ownCards = (this.db.prepare('SELECT id FROM cards WHERE deck_id = ?').all(deckId) as { id: string }[]).map((r) => r.id)
      if (!opts && children.length) throw new Error('This deck has subdecks: move its cards and lift its subdecks, or delete them with the deck')
      if (!opts && ownCards.length) throw new Error('This deck has cards: move them to another deck or delete them with the deck')

      if (opts?.mode === 'delete_cards') {
        const subtree = this.descendants([deckId])
        const placeholders = subtree.map(() => '?').join(',')
        const cardIds = this.db.prepare(`SELECT id FROM cards WHERE deck_id IN (${placeholders})`).all(...subtree) as { id: string }[]
        for (const c of cardIds) this.deleteCard(c.id)
        // Deepest first, so no deck ever points at a parent that is already gone.
        const byDepth = this.db
          .prepare(
            `WITH RECURSIVE sub(id, depth) AS (
               SELECT id, 0 FROM decks WHERE id = ?
               UNION SELECT d.id, sub.depth + 1 FROM decks d JOIN sub ON d.parent_id = sub.id
             ) SELECT id FROM sub GROUP BY id ORDER BY max(depth) DESC`
          )
          .all(deckId) as { id: string }[]
        const del = this.db.prepare('DELETE FROM decks WHERE id = ?')
        for (const d of byDepth) del.run(d.id)
        return
      }

      if (opts?.mode === 'move') {
        if (ownCards.length) {
          if (!opts.to || !this.getDeck(opts.to)) throw new Error('Choose another existing deck to move the cards to')
          if (this.descendants([deckId]).includes(opts.to)) throw new Error('Choose another deck, outside the one being deleted and its subdecks')
          this.db.prepare('UPDATE cards SET deck_id = ?, updated_at = ? WHERE deck_id = ?').run(opts.to, now(), deckId)
        }
        if (children.length) {
          // Free the deleted deck's own name first, so a subdeck sharing it can take it under the parent.
          this.db.prepare('UPDATE decks SET name = ? WHERE id = ?').run(deckId, deckId)
          const lift = this.db.prepare('UPDATE decks SET parent_id = ?, name = ? WHERE id = ?')
          for (const c of children) lift.run(deck.parent_id, this.freeDeckName(c.name.trim(), deck.parent_id, c.id), c.id)
        }
      }
      this.db.prepare('DELETE FROM decks WHERE id = ?').run(deckId)
    })
  }
  /**
   * Card and due counts per deck. Cards include all of the deck's subdecks; due cards only the subdecks sharing the
   * deck's effective state (what selecting it would study), and none for an effectively archived deck.
   */
  deckStats(at: string): Record<string, { cards: number; due: number }> {
    const rows = this.db
      .prepare(
        `WITH RECURSIVE ${EFFECTIVE_CTE},
         tree(root, id) AS (
           SELECT id, id FROM decks
           UNION SELECT tree.root, d.id FROM decks d JOIN tree ON d.parent_id = tree.id
         )
         SELECT d.id,
           (SELECT COUNT(*) FROM tree t JOIN cards c ON c.deck_id = t.id WHERE t.root = d.id) AS cards,
           (SELECT COUNT(*) FROM tree t JOIN cards c ON c.deck_id = t.id JOIN fsrs_cards f ON f.card_id = c.id
             JOIN eff te ON te.id = t.id JOIN eff re ON re.id = t.root
             WHERE t.root = d.id AND te.rank = re.rank AND re.rank < ${ARCHIVED_RANK}
               AND ${DUE_BY}) AS due
         FROM decks d`
      )
      .all(at) as { id: string; cards: number; due: number }[]
    return Object.fromEntries(rows.map((r) => [r.id, { cards: r.cards, due: r.due }]))
  }

  // ---------- cards ----------
  private card(r: any): Card {
    // buried_by_log is internal to sibling burying, so it stays off the Card.
    const { options_json, note_id, note_ord, note_kind, tags_json, buried_by_log: _buriedBy, ...rest } = r
    return {
      ...rest,
      manual_marking: bool(r.manual_marking),
      kind: r.kind ?? 'free',
      mcq: options_json ? JSON.parse(options_json) : null,
      lapses: r.lapses ?? 0,
      note: note_id ? { id: note_id, kind: note_kind as NoteKind, ord: note_ord } : null,
      tags: tags_json ? sortTags(JSON.parse(tags_json) as string[]) : []
    }
  }
  /**
   * Inserts a standalone free-text card for an import and returns its id, without reading it back (an import writes
   * up to 50,000 of them in one transaction).
   */
  insertImportedCard(deckId: string, question: string, answer: string, opts: { status: CardStatus; manualMarking: boolean }): string {
    const t = now()
    const cardId = id()
    this.db
      .prepare(
        `INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cardId, deckId, question, answer, opts.status, opts.manualMarking ? 1 : 0, t, t)
    return cardId
  }
  /**
   * Writes a card's imported review history: one 'imported' review-log entry (no mark) per rating, entry `i` going
   * from `states[i]` to `states[i + 1]` (JSON, stored as given), and the last state as its schedule, due at `dueAt`.
   */
  insertImportedHistory(
    cardId: string,
    h: { states: string[]; ratings: Grade[]; reviewedAt: string[]; answerMs: (number | null)[]; dueAt: string }
  ): void {
    const ins = this.db.prepare(
      `INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at, answer_ms)
       VALUES (?, ?, NULL, ?, 'imported', ?, ?, ?, ?)`
    )
    for (let i = 0; i < h.ratings.length; i++) ins.run(id(), cardId, h.ratings[i], h.states[i], h.states[i + 1], h.reviewedAt[i], h.answerMs[i])
    this.db
      .prepare(
        `INSERT INTO fsrs_cards (card_id, state_json, due_at) VALUES (?, ?, ?)
         ON CONFLICT(card_id) DO UPDATE SET state_json = excluded.state_json, due_at = excluded.due_at`
      )
      .run(cardId, h.states[h.states.length - 1], h.dueAt)
  }
  /** Inserts a free-text card; with `note`, as that note's card at `note.ord` (unique within the note). */
  createCard(
    deckId: string,
    question: string,
    answer: string,
    opts: { status?: CardStatus; manualMarking?: boolean; note?: { id: string; ord: number } } = {}
  ): Card {
    const t = now()
    const c = {
      id: id(),
      deck_id: deckId,
      question,
      answer,
      status: opts.status ?? 'queued',
      manual_marking: opts.manualMarking ? 1 : 0,
      note_id: opts.note?.id ?? null,
      note_ord: opts.note?.ord ?? null,
      created_at: t,
      updated_at: t
    }
    this.db
      .prepare(
        `INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, note_id, note_ord, created_at, updated_at)
         VALUES (@id, @deck_id, @question, @answer, @status, @manual_marking, @note_id, @note_ord, @created_at, @updated_at)`
      )
      .run(c)
    return this.getCard(c.id)!
  }
  getCard(cardId: string): Card | undefined {
    const r = this.db.prepare(`SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c WHERE c.id = ?`).get(cardId)
    return r ? this.card(r) : undefined
  }
  /**
   * A deck's cards, or with no deck every card outside effectively archived decks (every card at all with
   * `includeArchived`); newest first.
   */
  listCards(deckId?: string, opts: { includeArchived?: boolean } = {}): Card[] {
    const rows = deckId
      ? this.db.prepare(`SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c WHERE c.deck_id = ? ORDER BY c.created_at DESC`).all(deckId)
      : opts.includeArchived
        ? this.db.prepare(`SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c ORDER BY c.created_at DESC`).all()
        : this.db
          .prepare(
            `WITH RECURSIVE ${EFFECTIVE_CTE}
             SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c JOIN eff e ON e.id = c.deck_id WHERE e.rank < ${ARCHIVED_RANK} ORDER BY c.created_at DESC`
          )
          .all()
    return rows.map((r) => this.card(r))
  }
  /**
   * Cards whose question, answer or any multiple-choice option contains `query` as a literal substring (SQLite LIKE,
   * so ASCII letters ignore case; `%`, `_` and `\` match only themselves). Cards in effectively archived decks are
   * left out unless `includeArchived`. Question matches first, then newest first; at most `limit`, with the count of
   * the rest. An empty query matches nothing.
   */
  searchCards(query: string, opts: { includeArchived?: boolean; limit: number }): CardSearchResults {
    if (!query) return { hits: [], more: 0 }
    const pattern = `%${likeEscape(query)}%`
    const like = (col: string) => `${col} LIKE @p ESCAPE '\\'`
    const archived = opts.includeArchived ? '' : `AND c.deck_id IN (SELECT id FROM eff WHERE rank < ${ARCHIVED_RANK})`
    const rows = this.db
      .prepare(
        `WITH RECURSIVE ${EFFECTIVE_CTE}
         SELECT c.id, c.deck_id, c.kind, c.question, c.answer, c.options_json, ${lapsesOf('c')},
           ${like('c.question')} AS in_question, ${like('c.answer')} AS in_answer, COUNT(*) OVER () AS total
         FROM cards c
         WHERE (${like('c.question')} OR ${like('c.answer')}
           OR (c.options_json IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(c.options_json, '$.options') o WHERE ${like('o.value')})))
           ${archived}
         ORDER BY in_question DESC, c.created_at DESC, c.id
         LIMIT @limit`
      )
      .all({ p: pattern, limit: opts.limit }) as {
      id: string
      deck_id: string
      kind: CardKind | null
      question: string
      answer: string
      options_json: string | null
      in_question: number
      in_answer: number
      total: number
      lapses: number | null
    }[]
    const needle = asciiLower(query)
    const hits = rows.map((r): CardSearchHit => {
      const mcq = r.options_json ? (JSON.parse(r.options_json) as McqOptions) : null
      const option = mcq?.options.find((o, i) => i !== mcq.correct && asciiLower(o).includes(needle)) ?? null
      return {
        id: r.id,
        deck_id: r.deck_id,
        kind: r.kind ?? 'free',
        question: r.question,
        answer: r.answer,
        in_question: bool(r.in_question),
        in_answer: bool(r.in_answer),
        option,
        lapses: r.lapses ?? 0
      }
    })
    return { hits, more: rows.length ? rows[0].total - rows.length : 0 }
  }
  /** Every card's deck and question, for spotting duplicates on import. */
  listQuestions(): { deck_id: string; question: string }[] {
    return this.db.prepare('SELECT deck_id, question FROM cards').all() as { deck_id: string; question: string }[]
  }
  /** Each cloze note's passage, once per deck its cards are in, for spotting duplicate cloze rows on import. */
  listClozePassages(): { deck_id: string; text: string }[] {
    return this.db
      .prepare(
        "SELECT DISTINCT c.deck_id, json_extract(n.fields_json, '$.text') AS text FROM cards c JOIN notes n ON n.id = c.note_id WHERE n.kind = 'cloze'"
      )
      .all() as { deck_id: string; text: string }[]
  }
  listCardsSince(since: string): Card[] {
    return this.db
      .prepare(`SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c WHERE c.created_at >= ? OR c.updated_at >= ? ORDER BY c.created_at`)
      .all(since, since)
      .map((r) => this.card(r))
  }
  /** A result status (ready, needs_attention, failed) also clears the card's fixing marker; queued/generating keep it. */
  setCardStatus(cardId: string, status: CardStatus, reason: string | null = null): void {
    const result = status !== 'queued' && status !== 'generating'
    this.db
      .prepare(
        `UPDATE cards SET status = ?, status_reason = ?, updated_at = ?,
           fixing = CASE WHEN ? THEN NULL ELSE fixing END,
           fixing_since = CASE WHEN ? THEN NULL ELSE fixing_since END
         WHERE id = ?`
      )
      .run(status, reason, now(), result ? 1 : 0, result ? 1 : 0, cardId)
  }
  /** Marks a card as being fixed by the repair assistant, from now. */
  setFixing(cardId: string, kind: FixingKind): void {
    const t = now()
    this.db.prepare('UPDATE cards SET fixing = ?, fixing_since = ?, updated_at = ? WHERE id = ?').run(kind, t, t, cardId)
  }
  /** Cards marked as being fixed, oldest first. */
  listFixing(): { id: string; fixing_since: string }[] {
    return this.db.prepare('SELECT id, fixing_since FROM cards WHERE fixing IS NOT NULL ORDER BY fixing_since').all() as {
      id: string
      fixing_since: string
    }[]
  }
  /**
   * Expires fixes applied at or before `before`: the card needs attention with FIX_UNFINISHED_REASON and its
   * pending generation jobs are dropped, so a late job can't start. Returns the expired card ids.
   */
  expireFixing(before: string): string[] {
    return this.tx(() => {
      const ids = (this.db.prepare('SELECT id FROM cards WHERE fixing IS NOT NULL AND fixing_since <= ?').all(before) as { id: string }[]).map(
        (r) => r.id
      )
      const failJobs = this.db.prepare(
        "UPDATE generation_jobs SET status = 'failed', error = ?, updated_at = ? WHERE card_id = ? AND status IN ('queued','generating')"
      )
      for (const cardId of ids) {
        this.setCardStatus(cardId, 'needs_attention', FIX_UNFINISHED_REASON)
        failJobs.run(FIX_UNFINISHED_REASON, now(), cardId)
      }
      return ids
    })
  }
  updateCardText(cardId: string, question: string, answer: string): void {
    this.db
      .prepare('UPDATE cards SET question = ?, answer = ?, updated_at = ? WHERE id = ?')
      .run(question, answer, now(), cardId)
  }
  /** Inserts a multiple-choice card as ready; its answer is the correct option's text. */
  createMcqCard(deckId: string, question: string, mcq: McqOptions): Card {
    const t = now()
    const c = {
      id: id(),
      deck_id: deckId,
      question,
      answer: mcq.options[mcq.correct],
      options_json: JSON.stringify(mcq),
      created_at: t,
      updated_at: t
    }
    this.db
      .prepare(
        `INSERT INTO cards (id, deck_id, question, answer, status, manual_marking, kind, options_json, created_at, updated_at)
         VALUES (@id, @deck_id, @question, @answer, 'ready', 0, 'mcq', @options_json, @created_at, @updated_at)`
      )
      .run(c)
    return this.getCard(c.id)!
  }
  updateMcqCard(cardId: string, question: string, mcq: McqOptions): void {
    this.db
      .prepare(`UPDATE cards SET question = ?, answer = ?, options_json = ?, updated_at = ? WHERE id = ? AND kind = 'mcq'`)
      .run(question, mcq.options[mcq.correct], JSON.stringify(mcq), now(), cardId)
  }
  setManualMarking(cardId: string, manual: boolean): void {
    this.db.prepare('UPDATE cards SET manual_marking = ?, updated_at = ? WHERE id = ?').run(manual ? 1 : 0, now(), cardId)
  }
  /** Null: the card has no active check set (its checks no longer fit its text). */
  setActiveCheckSet(cardId: string, checkSetId: string | null): void {
    this.db.prepare('UPDATE cards SET active_check_set_id = ?, updated_at = ? WHERE id = ?').run(checkSetId, now(), cardId)
  }
  /**
   * Moves cards to another deck in one transaction. History hangs off the card id, so check versions,
   * marks, appeals, bank, review log and schedule move with it (as when a deck is deleted with `move`).
   * A missing deck or card fails the whole move.
   */
  moveCards(cardIds: string[], deckId: string): void {
    this.tx(() => {
      if (!this.getDeck(deckId)) throw new Error('The target deck no longer exists')
      const upd = this.db.prepare('UPDATE cards SET deck_id = ?, updated_at = ? WHERE id = ?')
      const t = now()
      // An update that touches no row names a missing card; throwing rolls back the ones already moved.
      for (const c of new Set(cardIds)) if (upd.run(deckId, t, c).changes === 0) throw new Error('Some of these cards no longer exist')
    })
  }
  /** Suspends cards with `reason`, or unsuspends them (null); throws, changing nothing, if an id names no card. */
  setSuspended(cardIds: string[], reason: SuspendReason | null): void {
    this.updateEach(cardIds, 'UPDATE cards SET suspended = ?, updated_at = ? WHERE id = ?', [reason])
  }
  /**
   * Buries cards until `untilIso`, or unburies them (null); throws, changing nothing, if an id names no card.
   * `byLog` records the rating that buried them as siblings; any other bury or unbury clears that record.
   */
  setBuried(cardIds: string[], untilIso: string | null, byLog: string | null = null): void {
    this.updateEach(cardIds, 'UPDATE cards SET buried_until = ?, buried_by_log = ?, updated_at = ? WHERE id = ?', [untilIso, byLog])
  }
  private updateEach(cardIds: string[], sql: string, values: (string | null)[]): void {
    this.tx(() => {
      const upd = this.db.prepare(sql)
      const t = now()
      for (const c of new Set(cardIds)) if (upd.run(...values, t, c).changes === 0) throw new Error('Some of these cards no longer exist')
    })
  }
  /**
   * The card's siblings that a rating now buries: ready, unsuspended and effectively due before `beforeIso` (a card
   * already buried until then is not), in ord order. Empty for a standalone card.
   */
  dueSiblingIds(cardId: string, beforeIso: string): string[] {
    return this.db
      .prepare(
        `SELECT c.id FROM cards r JOIN cards c ON c.note_id = r.note_id AND c.id <> r.id JOIN fsrs_cards f ON f.card_id = c.id
         WHERE r.id = ? AND ${STUDYABLE} AND ${EFFECTIVE_DUE} < ? ORDER BY c.note_ord`
      )
      .pluck()
      .all(cardId, beforeIso) as string[]
  }
  /** Cards still recorded as buried by the rating `logId`. */
  cardsBuriedBy(logId: string): string[] {
    return this.db.prepare('SELECT id FROM cards WHERE buried_by_log = ? ORDER BY note_ord').pluck().all(logId) as string[]
  }
  /** Moves the burial record from a replaced rating to its replacement. */
  moveBuriedBy(fromLogId: string, toLogId: string): void {
    this.db.prepare('UPDATE cards SET buried_by_log = ? WHERE buried_by_log = ?').run(toLogId, fromLogId)
  }
  /**
   * Copies a card into a deck: its content columns, its active check set as version 1 (with markability),
   * and its bank entries. No marks, appeals, repairs, review log or schedule are copied.
   * A card still queued or generating, or being fixed, is copied as queued (no reason); a multiple-choice card is
   * always copied as ready.
   */
  duplicateCard(cardId: string, deckId: string): Card {
    return this.tx(() => {
      const src = this.getCard(cardId)
      if (!src) throw new Error('This card no longer exists, so it can’t be duplicated')
      if (!this.getDeck(deckId)) throw new Error('The target deck no longer exists')
      const t = now()
      const newId = id()
      const cols = CARD_COPY_COLUMNS.join(', ')
      this.db
        .prepare(
          `INSERT INTO cards (id, deck_id, ${cols}, created_at, updated_at)
           SELECT ?, ?, ${cols}, ?, ? FROM cards WHERE id = ?`
        )
        .run(newId, deckId, t, t, cardId)
      // A card being fixed has a stale status and reason; its copy is generated afresh (the marker is never copied).
      if (src.fixing) this.db.prepare("UPDATE cards SET status = 'queued', status_reason = NULL WHERE id = ?").run(newId)
      // Multiple-choice cards have no generation step, so their copies are always ready.
      this.db.prepare("UPDATE cards SET status = 'ready', status_reason = NULL WHERE id = ? AND kind = 'mcq'").run(newId)
      this.db.prepare("UPDATE cards SET status = 'queued' WHERE id = ? AND status = 'generating'").run(newId)
      if (src.active_check_set_id) {
        const csId = id()
        this.db
          .prepare(
            `INSERT INTO check_sets (id, card_id, parent_id, version, author, fix_type, prompt_version, json,
               markability_passed, markability_json, saved_anyway, created_at)
             SELECT ?, ?, NULL, 1, author, fix_type, prompt_version, json,
               markability_passed, markability_json, saved_anyway, ? FROM check_sets WHERE id = ?`
          )
          .run(csId, newId, t, src.active_check_set_id)
        this.db.prepare('UPDATE cards SET active_check_set_id = ? WHERE id = ?').run(csId, newId)
      }
      const bank = this.db.prepare(
        'INSERT INTO bank_entries (id, card_id, answer, expected_verdict, source, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      for (const e of this.listBank(cardId)) bank.run(id(), newId, e.answer, e.expected_verdict, e.source, e.created_at)
      this.db.prepare('INSERT INTO card_tags (card_id, tag) SELECT ?, tag FROM card_tags WHERE card_id = ?').run(newId, cardId)
      return this.getCard(newId)!
    })
  }
  deleteCard(cardId: string): void {
    this.tx(() => {
      // marks/appeals/check_sets reference each other; delete children explicitly in dependency order.
      this.db.prepare('UPDATE cards SET active_check_set_id = NULL WHERE id = ?').run(cardId)
      this.db.prepare('DELETE FROM review_log WHERE card_id = ?').run(cardId)
      this.db.prepare('DELETE FROM repair_sessions WHERE card_id = ?').run(cardId)
      this.db.prepare('DELETE FROM appeals WHERE mark_id IN (SELECT id FROM marks WHERE card_id = ?)').run(cardId)
      // Appeals on its exam answers reference its check sets; the exam answers themselves outlive the card.
      this.db
        .prepare('DELETE FROM appeals WHERE exam_id IS NOT NULL AND (exam_id, exam_position) IN (SELECT exam_id, position FROM exam_answers WHERE card_id = ?)')
        .run(cardId)
      this.db.prepare('DELETE FROM marks WHERE card_id = ?').run(cardId)
      this.db.prepare('UPDATE check_sets SET parent_id = NULL WHERE card_id = ?').run(cardId)
      this.db.prepare('DELETE FROM check_sets WHERE card_id = ?').run(cardId)
      const noteId = (this.db.prepare('SELECT note_id FROM cards WHERE id = ?').get(cardId) as { note_id: string | null } | undefined)?.note_id
      this.db.prepare('DELETE FROM card_tags WHERE card_id = ?').run(cardId)
      this.db.prepare('DELETE FROM cards WHERE id = ?').run(cardId)
      // A note goes with its last card.
      if (noteId) this.db.prepare('DELETE FROM notes WHERE id = ? AND NOT EXISTS (SELECT 1 FROM cards WHERE note_id = ?)').run(noteId, noteId)
    })
  }

  // ---------- notes ----------
  /**
   * Notes own text shared by sibling cards (see `src/shared/cardNotes.ts` for each kind's fields and derivation).
   * Callers validate fields; the repo only stores them. Each card of a note keeps its own checks, schedule and history.
   */
  createNote(kind: NoteKind, fields: NoteFields): Note {
    const t = now()
    const noteId = id()
    this.db
      .prepare('INSERT INTO notes (id, kind, fields_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(noteId, kind, JSON.stringify(fields), t, t)
    return { id: noteId, kind, fields, created_at: t, updated_at: t }
  }
  /** A note with its fields and the cards it still has, in ord order, each with its tags (sorted by `sortTags`). */
  getNote(noteId: string): NoteDetail | undefined {
    const r = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId) as
      | { id: string; kind: NoteKind; fields_json: string; created_at: string; updated_at: string }
      | undefined
    if (!r) return undefined
    const rows = this.db.prepare('SELECT id, note_ord AS ord FROM cards WHERE note_id = ? ORDER BY note_ord').all(noteId) as { id: string; ord: number }[]
    const tags = this.tagsOfCards(rows.map((c) => c.id))
    const cards = rows.map((c) => ({ ...c, tags: sortTags(tags.get(c.id) ?? []) }))
    return { id: r.id, kind: r.kind, fields: JSON.parse(r.fields_json), created_at: r.created_at, updated_at: r.updated_at, cards }
  }
  /** Replaces a note's fields; its cards' text is re-derived by the caller. */
  updateNoteFields(noteId: string, fields: NoteFields): void {
    if (this.db.prepare('UPDATE notes SET fields_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(fields), now(), noteId).changes === 0)
      throw new Error('This note no longer exists')
  }
  /** Puts an existing card into a note at `ord` (unique within the note), leaving the rest of the card untouched. */
  setCardNote(cardId: string, noteId: string, ord: number): void {
    if (this.db.prepare('UPDATE cards SET note_id = ?, note_ord = ?, updated_at = ? WHERE id = ?').run(noteId, ord, now(), cardId).changes === 0)
      throw new Error('This card no longer exists')
  }
  /** The other cards of this card's note, in ord order; empty for a standalone or unknown card. */
  noteSiblingIds(cardId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT s.id FROM cards c JOIN cards s ON s.note_id = c.note_id AND s.id <> c.id
         WHERE c.id = ? AND c.note_id IS NOT NULL ORDER BY s.note_ord`
      )
      .all(cardId) as { id: string }[]
    return rows.map((r) => r.id)
  }

  // ---------- tags (rules in @shared/tags; TagService validates before calling these) ----------
  /** Throws, naming no card in particular, unless every id names a card. */
  requireCards(cardIds: readonly string[]): void {
    const has = this.db.prepare('SELECT 1 FROM cards WHERE id = ?').pluck()
    for (const c of new Set(cardIds)) if (!has.get(c)) throw new Error('Some of these cards no longer exist')
  }
  /** A card's tags in stored order (insertion order); empty for an untagged or missing card. */
  cardTags(cardId: string): string[] {
    return this.tagsOfCards([cardId]).get(cardId) ?? []
  }
  /** Each given card's tags in stored order, by card id (the statement prepared once); missing cards map to []. */
  tagsOfCards(cardIds: readonly string[]): Map<string, string[]> {
    const q = this.db.prepare('SELECT tag FROM card_tags WHERE card_id = ? ORDER BY rowid').pluck()
    const out = new Map<string, string[]>()
    for (const c of cardIds) if (!out.has(c)) out.set(c, q.all(c) as string[])
    return out
  }
  /** Replaces a card's tags with `tags` (normalised) and touches updated_at. Call inside a transaction with requireCards. */
  replaceCardTags(cardId: string, tags: readonly string[]): void {
    this.replaceTagsOn([cardId], tags)
  }
  /** Adds `tags` (normalised) a card lacks, keeping its spelling of those it has; touches updated_at only if it changed. */
  insertCardTags(cardId: string, tags: readonly string[]): void {
    this.insertTagsOn([cardId], tags)
  }
  /** Removes `tags` from a card, matched case-insensitively; touches updated_at only if it changed. */
  deleteCardTags(cardId: string, tags: readonly string[]): void {
    this.deleteTagsFrom([cardId], tags)
  }
  // Batch tag edits for many cards: each prepares its statements once and stamps every card it changes with one
  // time. Call inside a transaction with requireCards; `tags` are normalised.
  /** Replaces every given card's tags with `tags` and touches each card's updated_at. */
  replaceTagsOn(cardIds: readonly string[], tags: readonly string[]): void {
    const clear = this.db.prepare('DELETE FROM card_tags WHERE card_id = ?')
    const ins = this.db.prepare('INSERT OR IGNORE INTO card_tags (card_id, tag) VALUES (?, ?)')
    const touch = this.db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?')
    const t = now()
    for (const c of new Set(cardIds)) {
      clear.run(c)
      for (const tag of tags) ins.run(c, tag)
      touch.run(t, c)
    }
  }
  /** Adds `tags` each card lacks (in any case); returns the ids of the cards that gained a tag, only those touched. */
  insertTagsOn(cardIds: readonly string[], tags: readonly string[]): string[] {
    const ins = this.db.prepare('INSERT OR IGNORE INTO card_tags (card_id, tag) VALUES (?, ?)')
    return this.touchChanged(cardIds, (c) => tags.reduce((n, tag) => n + ins.run(c, tag).changes, 0))
  }
  /** Removes `tags` (case-insensitively) from each card; returns the ids of the cards that lost a tag, only those touched. */
  deleteTagsFrom(cardIds: readonly string[], tags: readonly string[]): string[] {
    const del = this.db.prepare('DELETE FROM card_tags WHERE card_id = ? AND lower(tag) = lower(?)')
    return this.touchChanged(cardIds, (c) => tags.reduce((n, tag) => n + del.run(c, tag).changes, 0))
  }
  /** Runs `edit` (returning rows changed) on each distinct card, stamping one updated_at on those it changed. */
  private touchChanged(cardIds: readonly string[], edit: (cardId: string) => number): string[] {
    const touch = this.db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?')
    const t = now()
    const changed: string[] = []
    for (const c of new Set(cardIds)) {
      if (!edit(c)) continue
      touch.run(t, c)
      changed.push(c)
    }
    return changed
  }
  /**
   * Every tag on at least one card, once per `tagKey`, with how many cards carry it; sorted by `sortTags`. Where cards
   * spell a tag differently, the spelling most cards use wins (ties: the first in sort order).
   */
  listTagCounts(): TagCount[] {
    const rows = this.db.prepare('SELECT tag, count(*) AS n FROM card_tags GROUP BY tag').all() as { tag: string; n: number }[]
    const byKey = new Map<string, { tag: string; best: number; count: number }>()
    for (const { tag, n } of rows) {
      const k = tagKey(tag)
      const g = byKey.get(k)
      if (!g) byKey.set(k, { tag, best: n, count: n })
      else {
        g.count += n
        if (n > g.best || (n === g.best && sortTags([tag, g.tag])[0] === tag)) Object.assign(g, { tag, best: n })
      }
    }
    const groups = [...byKey.values()]
    const order = sortTags(groups.map((g) => g.tag))
    const at = new Map(order.map((t, i) => [t, i]))
    return groups.sort((a, b) => at.get(a.tag)! - at.get(b.tag)!).map(({ tag, count }) => ({ tag, count }))
  }

  // ---------- check sets (immutable) ----------
  private checkSet(r: any): CheckSetRow {
    return {
      ...r,
      json: JSON.parse(r.json),
      markability_passed: r.markability_passed === null ? null : bool(r.markability_passed),
      markability: r.markability_json ? JSON.parse(r.markability_json) : null,
      saved_anyway: bool(r.saved_anyway)
    }
  }
  insertCheckSet(input: {
    card_id: string
    parent_id: string | null
    author: Author
    fix_type?: CheckSetRow['fix_type']
    prompt_version?: string | null
    json: CheckSet
    saved_anyway?: boolean
  }): CheckSetRow {
    const version =
      ((this.db.prepare('SELECT MAX(version) v FROM check_sets WHERE card_id = ?').get(input.card_id) as any)?.v ?? 0) + 1
    const row = {
      id: id(),
      card_id: input.card_id,
      parent_id: input.parent_id,
      version,
      author: input.author,
      fix_type: input.fix_type ?? null,
      prompt_version: input.prompt_version ?? null,
      json: JSON.stringify(input.json),
      saved_anyway: input.saved_anyway ? 1 : 0,
      created_at: now()
    }
    this.db
      .prepare(
        `INSERT INTO check_sets (id, card_id, parent_id, version, author, fix_type, prompt_version, json, saved_anyway, created_at)
         VALUES (@id, @card_id, @parent_id, @version, @author, @fix_type, @prompt_version, @json, @saved_anyway, @created_at)`
      )
      .run(row)
    return this.getCheckSet(row.id)!
  }
  /** The only mutable field: the markability verdict computed after insert. */
  setMarkability(checkSetId: string, passed: boolean, run?: RegressionResult): void {
    this.db
      .prepare('UPDATE check_sets SET markability_passed = ?, markability_json = COALESCE(?, markability_json) WHERE id = ?')
      .run(passed ? 1 : 0, run ? JSON.stringify(run) : null, checkSetId)
  }
  getCheckSet(checkSetId: string): CheckSetRow | undefined {
    const r = this.db.prepare('SELECT * FROM check_sets WHERE id = ?').get(checkSetId)
    return r ? this.checkSet(r) : undefined
  }
  listCheckSets(cardId: string): CheckSetRow[] {
    return this.db
      .prepare('SELECT * FROM check_sets WHERE card_id = ? ORDER BY version DESC')
      .all(cardId)
      .map((r) => this.checkSet(r))
  }
  activeCheckSet(cardId: string): CheckSetRow | undefined {
    const c = this.getCard(cardId)
    return c?.active_check_set_id ? this.getCheckSet(c.active_check_set_id) : undefined
  }

  // ---------- regression bank ----------
  addBankEntry(cardId: string, answer: string, expected: 'correct' | 'wrong', source: BankSource): BankEntry {
    const e: BankEntry = { id: id(), card_id: cardId, answer, expected_verdict: expected, source, created_at: now() }
    this.db
      .prepare(
        `INSERT INTO bank_entries (id, card_id, answer, expected_verdict, source, created_at)
         VALUES (@id, @card_id, @answer, @expected_verdict, @source, @created_at)`
      )
      .run(e)
    return e
  }
  listBank(cardId: string): BankEntry[] {
    return this.db.prepare('SELECT * FROM bank_entries WHERE card_id = ? ORDER BY created_at').all(cardId) as BankEntry[]
  }
  listAllUserBank(): BankEntry[] {
    return this.db.prepare("SELECT * FROM bank_entries WHERE source IN ('user','appeal')").all() as BankEntry[]
  }
  deleteBankEntry(entryId: string): void {
    this.db.prepare('DELETE FROM bank_entries WHERE id = ?').run(entryId)
  }
  replaceSeededBank(cardId: string, entries: { answer: string; expected: 'correct' | 'wrong' }[]): void {
    this.tx(() => {
      this.db.prepare("DELETE FROM bank_entries WHERE card_id = ? AND source = 'seeded'").run(cardId)
      for (const e of entries) this.addBankEntry(cardId, e.answer, e.expected, 'seeded')
    })
  }

  // ---------- marker profiles ----------
  private profile(r: any): MarkerProfile {
    return { ...r, report: JSON.parse(r.report_json) }
  }
  saveMarkerProfile(marker: MarkerKind, modelVersion: string, report: CalibrationReport): MarkerProfile {
    const row = {
      id: id(),
      marker,
      model_version: modelVersion,
      t_yes: report.t_yes,
      t_no: report.t_no,
      calibrated_at: now(),
      report_json: JSON.stringify(report)
    }
    this.db
      .prepare(
        `INSERT INTO marker_profiles (id, marker, model_version, t_yes, t_no, calibrated_at, report_json)
         VALUES (@id, @marker, @model_version, @t_yes, @t_no, @calibrated_at, @report_json)`
      )
      .run(row)
    return this.profile(row)
  }
  /** Latest calibrated profile for (marker, model version), if any. */
  findMarkerProfile(marker: MarkerKind, modelVersion: string): MarkerProfile | undefined {
    const r = this.db
      .prepare('SELECT * FROM marker_profiles WHERE marker = ? AND model_version = ? ORDER BY calibrated_at DESC LIMIT 1')
      .get(marker, modelVersion)
    return r ? this.profile(r) : undefined
  }
  listMarkerProfiles(): MarkerProfile[] {
    return this.db.prepare('SELECT * FROM marker_profiles ORDER BY calibrated_at DESC').all().map((r) => this.profile(r))
  }

  // ---------- marks ----------
  private mark(r: any): MarkRow {
    return { ...r, results: JSON.parse(r.results_json), overridden: bool(r.overridden), suspect: bool(r.suspect) }
  }
  insertMark(m: {
    card_id: string
    check_set_id: string | null
    marker_profile_id: string | null
    learner_answer: string
    results: Record<string, CheckResult>
    verdict: Verdict
    subtype: VerdictSubtype
    reason: string
    answer_ms?: number | null
  }): MarkRow {
    const row = { id: id(), ...m, answer_ms: m.answer_ms ?? null, results_json: JSON.stringify(m.results), created_at: now() }
    this.db
      .prepare(
        `INSERT INTO marks (id, card_id, check_set_id, marker_profile_id, learner_answer, results_json, verdict, subtype, reason, created_at, answer_ms)
         VALUES (@id, @card_id, @check_set_id, @marker_profile_id, @learner_answer, @results_json, @verdict, @subtype, @reason, @created_at, @answer_ms)`
      )
      .run(row)
    return this.getMark(row.id)!
  }
  getMark(markId: string): MarkRow | undefined {
    const r = this.db.prepare('SELECT * FROM marks WHERE id = ?').get(markId)
    return r ? this.mark(r) : undefined
  }
  listMarks(cardId: string): MarkRow[] {
    return this.db
      .prepare('SELECT * FROM marks WHERE card_id = ? ORDER BY created_at DESC')
      .all(cardId)
      .map((r) => this.mark(r))
  }
  setMarkOverridden(markId: string): void {
    this.db.prepare('UPDATE marks SET overridden = 1 WHERE id = ?').run(markId)
  }
  flagMarksSuspect(cardId: string, before: string): void {
    this.db.prepare('UPDATE marks SET suspect = 1 WHERE card_id = ? AND created_at <= ?').run(cardId, before)
  }

  // ---------- FSRS state + review log ----------
  getFsrsState(cardId: string): { state: unknown; due_at: string } | undefined {
    const r = this.db.prepare('SELECT state_json, due_at FROM fsrs_cards WHERE card_id = ?').get(cardId) as any
    return r ? { state: JSON.parse(r.state_json), due_at: r.due_at } : undefined
  }
  setFsrsState(cardId: string, state: unknown, dueAt: string): void {
    this.db
      .prepare(
        `INSERT INTO fsrs_cards (card_id, state_json, due_at) VALUES (?, ?, ?)
         ON CONFLICT(card_id) DO UPDATE SET state_json = excluded.state_json, due_at = excluded.due_at`
      )
      .run(cardId, JSON.stringify(state), dueAt)
  }
  deleteFsrsState(cardId: string): void {
    this.db.prepare('DELETE FROM fsrs_cards WHERE card_id = ?').run(cardId)
  }
  private log(r: any): ReviewLogRow {
    return { ...r, state_before: JSON.parse(r.state_before_json), state_after: JSON.parse(r.state_after_json) }
  }
  appendReviewLog(e: {
    card_id: string
    mark_id: string | null
    rating: Grade
    source: RatingSource
    state_before: unknown
    state_after: unknown
    reviewed_at: string
    answer_ms?: number | null
  }): ReviewLogRow {
    const row = {
      id: id(),
      ...e,
      answer_ms: e.answer_ms ?? null,
      state_before_json: JSON.stringify(e.state_before),
      state_after_json: JSON.stringify(e.state_after)
    }
    this.db
      .prepare(
        `INSERT INTO review_log (id, card_id, mark_id, rating, source, state_before_json, state_after_json, reviewed_at, answer_ms)
         VALUES (@id, @card_id, @mark_id, @rating, @source, @state_before_json, @state_after_json, @reviewed_at, @answer_ms)`
      )
      .run(row)
    return this.getReviewLog(row.id)!
  }
  getReviewLog(logId: string): ReviewLogRow | undefined {
    const r = this.db.prepare('SELECT * FROM review_log WHERE id = ?').get(logId)
    return r ? this.log(r) : undefined
  }
  findReviewLogByMark(markId: string): ReviewLogRow | undefined {
    const r = this.db
      .prepare('SELECT * FROM review_log WHERE mark_id = ? AND superseded_by IS NULL AND undone_at IS NULL')
      .get(markId)
    return r ? this.log(r) : undefined
  }
  /** True when the mark's rating was undone and it has no live rating now. */
  markRatingUndone(markId: string): boolean {
    if (this.findReviewLogByMark(markId)) return false
    return !!this.db.prepare('SELECT 1 FROM review_log WHERE mark_id = ? AND undone_at IS NOT NULL').get(markId)
  }
  /** Live entries (neither replaced nor undone) in time order; with `includeSuperseded`, every entry. */
  listReviewLog(cardId: string, includeSuperseded = false): ReviewLogRow[] {
    const sql = includeSuperseded
      ? 'SELECT * FROM review_log WHERE card_id = ? ORDER BY reviewed_at, rowid'
      : 'SELECT * FROM review_log WHERE card_id = ? AND superseded_by IS NULL AND undone_at IS NULL ORDER BY reviewed_at, rowid'
    return this.db.prepare(sql).all(cardId).map((r) => this.log(r))
  }
  supersede(logId: string, replacementId: string): void {
    this.db.prepare('UPDATE review_log SET superseded_by = ? WHERE id = ?').run(replacementId, logId)
  }
  markReviewLogUndone(logId: string, at: string): void {
    this.db.prepare('UPDATE review_log SET undone_at = ? WHERE id = ?').run(at, logId)
  }
  updateLogStates(logId: string, before: unknown, after: unknown): void {
    this.db
      .prepare('UPDATE review_log SET state_before_json = ?, state_after_json = ? WHERE id = ?')
      .run(JSON.stringify(before), JSON.stringify(after), logId)
  }
  /**
   * Due cards of every kind (ready, not suspended, due and any burial over by `at`), with their effective due date.
   * Same filter (`DUE_BY`) as `deckStats` due counts, `dueCardStates` and `readySchedules`, so they agree.
   */
  dueCards(deckIds: string[], at: string): { card: Card; due_at: string }[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT c.*, json_extract(f.state_json, '$.lapses') AS lapses, ${tagsOf('c')}, ${noteKindOf('c')}, ${EFFECTIVE_DUE} AS f_due FROM cards c JOIN fsrs_cards f ON f.card_id = c.id
         WHERE ${DUE_BY} AND c.deck_id IN (${placeholders})
         ORDER BY f_due`
      )
      .all(at, ...deckIds) as any[]
    return rows.map(({ f_due, ...r }) => ({ card: this.card(r), due_at: f_due }))
  }

  /**
   * Ready, unsuspended cards in the decks with their FSRS state and effective due date (later of the schedule's
   * and the burial's end), for the forecast and due counts: `due_at <= at` here matches `dueCards`. Maturity uses
   * `maturitySchedules`, which keeps suspended cards.
   */
  readySchedules(deckIds: string[]): { card_id: string; deck_id: string; state: unknown; due_at: string }[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT c.id AS card_id, c.deck_id, f.state_json, ${EFFECTIVE_DUE} AS due_at FROM cards c JOIN fsrs_cards f ON f.card_id = c.id
         WHERE ${STUDYABLE} AND c.deck_id IN (${placeholders}) ORDER BY due_at`
      )
      .all(...deckIds) as any[]
    return rows.map(({ state_json, ...r }) => ({ ...r, state: JSON.parse(state_json) }))
  }

  /**
   * Every ready card in the decks with its FSRS state, suspended or not (burial is irrelevant), for maturity:
   * suspending a card pauses its study but doesn't change how well it is known, so the mature count and its
   * history keep it. The queue, forecast and due counts use `readySchedules` instead.
   */
  maturitySchedules(deckIds: string[]): { card_id: string; state: unknown }[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT c.id AS card_id, f.state_json FROM cards c JOIN fsrs_cards f ON f.card_id = c.id
         WHERE c.status = 'ready' AND c.deck_id IN (${placeholders})`
      )
      .all(...deckIds) as { card_id: string; state_json: string }[]
    return rows.map((r) => ({ card_id: r.card_id, state: JSON.parse(r.state_json) }))
  }

  /**
   * Reviews that count for statistics, once each with their current rating: entries replaced by another
   * entry are left out, but entries retired by a schedule reset (superseded by themselves) still happened.
   * Undone entries are left out.
   */
  countedReviews(deckIds: string[], sinceIso?: string): ReviewLogRow[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    return this.db
      .prepare(
        `SELECT l.* FROM review_log l JOIN cards c ON c.id = l.card_id
         WHERE (l.superseded_by IS NULL OR l.superseded_by = l.id) AND l.undone_at IS NULL
           AND c.deck_id IN (${placeholders}) AND l.reviewed_at >= ?
         ORDER BY l.reviewed_at, l.rowid`
      )
      .all(...deckIds, sinceIso ?? '')
      .map((r) => this.log(r))
  }

  /** Every counted review in these decks (same filter as `countedReviews`), with its card's deck, unordered: for study history. */
  countedReviewDays(deckIds: string[]): { reviewed_at: string; rating: Grade; deck_id: string }[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    return this.db
      .prepare(
        `SELECT l.reviewed_at, l.rating, c.deck_id FROM review_log l JOIN cards c ON c.id = l.card_id
         WHERE (l.superseded_by IS NULL OR l.superseded_by = l.id) AND l.undone_at IS NULL
           AND c.deck_id IN (${placeholders})`
      )
      .all(...deckIds) as { reviewed_at: string; rating: Grade; deck_id: string }[]
  }

  /**
   * FSRS state numbers (0 New, 1 Learning, 2 Review, 3 Relearning) of the cards in these decks due by `at`, in
   * one query (same `DUE_BY` filter as `dueCards`), for daily limits.
   */
  dueCardStates(deckIds: string[], at: string): Map<string, unknown> {
    if (!deckIds.length) return new Map()
    const placeholders = deckIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT f.card_id, json_extract(f.state_json, '$.state') AS state FROM cards c JOIN fsrs_cards f ON f.card_id = c.id
         WHERE ${DUE_BY} AND c.deck_id IN (${placeholders})`
      )
      .all(at, ...deckIds) as { card_id: string; state: unknown }[]
    return new Map(rows.map((r) => [r.card_id, r.state]))
  }

  /**
   * Live reviews (not replaced, not retired by a reset, not undone) since `sinceIso` across all decks, counted per
   * card's current deck by the card's state before the review: New → `new`, Review → `review` (others are not counted).
   */
  reviewsDoneSince(sinceIso: string): Map<string, { new: number; review: number }> {
    const rows = this.db
      .prepare(
        `SELECT c.deck_id, json_extract(l.state_before_json, '$.state') AS state, count(*) AS n
         FROM review_log l JOIN cards c ON c.id = l.card_id
         WHERE l.reviewed_at >= ? AND l.superseded_by IS NULL AND l.undone_at IS NULL
         GROUP BY c.deck_id, state`
      )
      .all(sinceIso) as { deck_id: string; state: unknown; n: number }[]
    const out = new Map<string, { new: number; review: number }>()
    for (const r of rows) {
      const kind = r.state === 0 ? 'new' : r.state === 2 ? 'review' : null
      if (!kind) continue
      const t = out.get(r.deck_id) ?? { new: 0, review: 0 }
      t[kind] += r.n
      out.set(r.deck_id, t)
    }
    return out
  }

  /** Durations of the latest timed counted reviews across all decks, newest first. */
  recentAnswerDurations(limit: number): number[] {
    return (
      this.db
        .prepare(
          `SELECT answer_ms FROM review_log
           WHERE answer_ms IS NOT NULL AND (superseded_by IS NULL OR superseded_by = id) AND undone_at IS NULL
           ORDER BY reviewed_at DESC, rowid DESC LIMIT ?`
        )
        .all(limit) as { answer_ms: number }[]
    ).map((r) => r.answer_ms)
  }

  // ---------- appeals ----------
  private appeal(r: any): AppealRow {
    return {
      ...r,
      transcript: JSON.parse(r.transcript_json),
      proposal: r.proposal_json ? JSON.parse(r.proposal_json) : null
    }
  }
  /** An appeal on a study mark, or (with `exam`) on the answer at that position of a finished exam. */
  createAppeal(markId: string | null, oldCheckSetId: string, exam?: { examId: string; position: number }): AppealRow {
    const row = {
      id: id(),
      mark_id: exam ? null : markId,
      exam_id: exam?.examId ?? null,
      exam_position: exam?.position ?? null,
      transcript_json: '[]',
      old_check_set_id: oldCheckSetId,
      created_at: now()
    }
    this.db
      .prepare(
        `INSERT INTO appeals (id, mark_id, exam_id, exam_position, transcript_json, old_check_set_id, created_at)
         VALUES (@id, @mark_id, @exam_id, @exam_position, @transcript_json, @old_check_set_id, @created_at)`
      )
      .run(row)
    return this.getAppeal(row.id)!
  }
  /** The newest appeal still open on an exam answer. */
  openExamAppeal(examId: string, position: number): AppealRow | undefined {
    const r = this.db
      .prepare('SELECT * FROM appeals WHERE exam_id = ? AND exam_position = ? AND closed_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1')
      .get(examId, position)
    return r ? this.appeal(r) : undefined
  }
  getAppeal(appealId: string): AppealRow | undefined {
    const r = this.db.prepare('SELECT * FROM appeals WHERE id = ?').get(appealId)
    return r ? this.appeal(r) : undefined
  }
  saveAppealTranscript(appealId: string, transcript: ChatMessage[], proposal: AppealProposal | null): void {
    this.db
      .prepare('UPDATE appeals SET transcript_json = ?, proposal_json = ? WHERE id = ?')
      .run(JSON.stringify(transcript), proposal ? JSON.stringify(proposal) : null, appealId)
  }
  closeAppeal(appealId: string, fixType: FixType, finalVerdict: 'correct' | 'wrong', newCheckSetId: string | null): void {
    this.db
      .prepare('UPDATE appeals SET fix_type = ?, final_verdict = ?, new_check_set_id = ?, closed_at = ? WHERE id = ?')
      .run(fixType, finalVerdict, newCheckSetId, now(), appealId)
  }
  listAppealsForCard(cardId: string): AppealRow[] {
    return this.db
      .prepare(
        `SELECT a.* FROM appeals a
           LEFT JOIN marks m ON m.id = a.mark_id
           LEFT JOIN exam_answers e ON e.exam_id = a.exam_id AND e.position = a.exam_position
         WHERE coalesce(m.card_id, e.card_id) = ? ORDER BY a.created_at DESC`
      )
      .all(cardId)
      .map((r) => this.appeal(r))
  }

  // ---------- repair sessions ----------
  private repair(r: any): RepairSession {
    return {
      ...r,
      transcript: JSON.parse(r.transcript_json),
      options: r.options_json ? JSON.parse(r.options_json) : null
    }
  }
  createRepairSession(cardId: string, checkSetId: string | null): RepairSession {
    const row = { id: id(), card_id: cardId, check_set_id: checkSetId, transcript_json: '[]', created_at: now() }
    this.db
      .prepare(
        `INSERT INTO repair_sessions (id, card_id, check_set_id, transcript_json, created_at)
         VALUES (@id, @card_id, @check_set_id, @transcript_json, @created_at)`
      )
      .run(row)
    return this.getRepairSession(row.id)!
  }
  getRepairSession(sessionId: string): RepairSession | undefined {
    const r = this.db.prepare('SELECT * FROM repair_sessions WHERE id = ?').get(sessionId)
    return r ? this.repair(r) : undefined
  }
  /** The open session for a card, if any. */
  openRepairSession(cardId: string): RepairSession | undefined {
    const r = this.db
      .prepare('SELECT * FROM repair_sessions WHERE card_id = ? AND closed_at IS NULL ORDER BY created_at DESC LIMIT 1')
      .get(cardId)
    return r ? this.repair(r) : undefined
  }
  saveRepairSession(sessionId: string, transcript: ChatMessage[], options: RepairOption[] | null): void {
    this.db
      .prepare('UPDATE repair_sessions SET transcript_json = ?, options_json = ? WHERE id = ?')
      .run(JSON.stringify(transcript), options ? JSON.stringify(options) : null, sessionId)
  }
  closeRepairSession(sessionId: string, action: RepairAction): void {
    this.db.prepare('UPDATE repair_sessions SET applied_action = ?, closed_at = ? WHERE id = ?').run(action, now(), sessionId)
  }

  // ---------- exams ----------
  /**
   * Cards an exam may ask, due or not: ready, not suspended (buried cards stay eligible), and either multiple
   * choice or free text that is marked automatically and has an active check set.
   */
  examCandidates(deckIds: string[]): Card[] {
    if (!deckIds.length) return []
    const placeholders = deckIds.map(() => '?').join(',')
    return this.db
      .prepare(
        `SELECT c.*, ${lapsesOf('c')}, ${tagsOf('c')}, ${noteKindOf('c')} FROM cards c WHERE c.status = 'ready' AND c.suspended IS NULL AND c.deck_id IN (${placeholders})
           AND (c.kind = 'mcq' OR (c.manual_marking = 0 AND c.active_check_set_id IS NOT NULL))
         ORDER BY c.created_at, c.id`
      )
      .all(...deckIds)
      .map((r) => this.card(r))
  }
  createExam(input: { decks: ExamDeck[]; time_limit_ms: number | null; started_at: string; questions: ExamQuestionInput[] }): string {
    const examId = id()
    this.tx(() => {
      this.db
        .prepare('INSERT INTO exam_sessions (id, decks_json, size, time_limit_ms, started_at) VALUES (?, ?, ?, ?, ?)')
        .run(examId, JSON.stringify(input.decks), input.questions.length, input.time_limit_ms, input.started_at)
      const ins = this.db.prepare(
        `INSERT INTO exam_answers (exam_id, position, card_id, kind, question, answer_key, check_set_id, mcq_json, choices_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      input.questions.forEach((q, i) =>
        ins.run(
          examId,
          i,
          q.card_id,
          q.kind,
          q.question,
          q.answer_key,
          q.check_set_id,
          q.mcq ? JSON.stringify(q.mcq) : null,
          q.choices ? JSON.stringify(q.choices) : null
        )
      )
    })
    return examId
  }
  private examSession({ decks_json, ...r }: any): ExamSessionRow {
    return { ...r, decks: JSON.parse(decks_json) }
  }
  getExamSession(examId: string): ExamSessionRow | undefined {
    const r = this.db.prepare('SELECT * FROM exam_sessions WHERE id = ?').get(examId)
    return r ? this.examSession(r) : undefined
  }
  /** Newest first. */
  listExamSessions(): ExamSessionRow[] {
    return this.db
      .prepare('SELECT * FROM exam_sessions ORDER BY started_at DESC, rowid DESC')
      .all()
      .map((r) => this.examSession(r))
  }
  examAnswers(examId: string): ExamAnswerRow[] {
    return this.db
      .prepare('SELECT * FROM exam_answers WHERE exam_id = ? ORDER BY position')
      .all(examId)
      .map(({ mcq_json, choices_json, results_json, flagged, ...r }: any) => ({
        ...r,
        flagged: flagged === 1,
        results: results_json ? JSON.parse(results_json) : null,
        mcq: mcq_json ? JSON.parse(mcq_json) : null,
        choices: choices_json ? JSON.parse(choices_json) : null
      }))
  }
  /** Which of these card ids still exist, in one query (for deciding which exam answers can be disputed). */
  existingCardIds(ids: string[]): Set<string> {
    return this.existingIds('cards', ids)
  }
  /** Which of these check-set ids still exist, in one query. */
  existingCheckSetIds(ids: string[]): Set<string> {
    return this.existingIds('check_sets', ids)
  }
  private existingIds(table: 'cards' | 'check_sets', ids: string[]): Set<string> {
    if (!ids.length) return new Set()
    const rows = this.db
      .prepare(`SELECT id FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`)
      .all(JSON.stringify([...new Set(ids)])) as { id: string }[]
    return new Set(rows.map((r) => r.id))
  }
  /**
   * Saves (or replaces) the answer to a question of a running exam; false when the exam is finished or the
   * question doesn't exist. Think time is added to any earlier visits'. A changed answer loses any mark it
   * had (marks from before deferred marking), so it is marked again at submit; an unchanged one keeps it.
   */
  saveExamAnswer(examId: string, position: number, a: { answer: string; answer_ms: number | null; answered_at: string }): boolean {
    const res = this.db
      .prepare(
        `UPDATE exam_answers SET
           verdict = CASE WHEN answer IS @answer THEN verdict ELSE NULL END,
           reason = CASE WHEN answer IS @answer THEN reason ELSE NULL END,
           mark_error = NULL,
           answer = @answer,
           answer_ms = CASE WHEN @ms IS NULL THEN answer_ms ELSE coalesce(answer_ms, 0) + @ms END,
           answered_at = @at
         WHERE exam_id = @exam AND position = @position
           AND (SELECT finished_at FROM exam_sessions WHERE id = @exam) IS NULL`
      )
      .run({ answer: a.answer, ms: a.answer_ms, at: a.answered_at, exam: examId, position })
    return res.changes === 1
  }
  /** Flags or unflags a question of a running exam; false when the exam is finished or there's no such question. */
  setExamFlag(examId: string, position: number, flagged: boolean): boolean {
    const res = this.db
      .prepare(
        `UPDATE exam_answers SET flagged = ? WHERE exam_id = ? AND position = ?
           AND (SELECT finished_at FROM exam_sessions WHERE id = ?) IS NULL`
      )
      .run(flagged ? 1 : 0, examId, position, examId)
    return res.changes === 1
  }
  /** Stores the mark of a saved, still unmarked answer and rescores the exam; false when it has a mark already. */
  recordExamMark(examId: string, position: number, m: { verdict: Verdict; reason: string; results?: Record<string, CheckResult> }): boolean {
    return this.tx(() => {
      const res = this.db
        .prepare(
          `UPDATE exam_answers SET verdict = ?, reason = ?, results_json = ?, mark_error = NULL
           WHERE exam_id = ? AND position = ? AND answered_at IS NOT NULL AND verdict IS NULL`
        )
        .run(m.verdict, m.reason, m.results ? JSON.stringify(m.results) : null, examId, position)
      if (res.changes !== 1) return false
      this.rescoreExam(examId)
      return true
    })
  }
  /** Records why marking a saved answer failed; it stays unmarked. */
  recordExamMarkError(examId: string, position: number, message: string): void {
    this.db
      .prepare('UPDATE exam_answers SET mark_error = ? WHERE exam_id = ? AND position = ? AND answered_at IS NOT NULL AND verdict IS NULL')
      .run(message, examId, position)
  }
  /**
   * An appeal's final verdict for a marked answer of a finished exam (never one still unmarked: see
   * recordExamMark). When the appeal saved a check set (`checkSetId`), the answer moves to it, verdict kept
   * or not, and its results become `results` (the answer marked by that set; null when unknown), so the old
   * set's results never sit next to the new set. A changed verdict takes `reason`, remembers the verdict
   * from before the first change in `adjusted_from` (cleared when the appeal restores it) and rescores the
   * exam. False when nothing changed.
   */
  overrideExamVerdict(
    examId: string,
    position: number,
    verdict: Verdict,
    reason: string,
    checkSetId: string | null,
    results: Record<string, CheckResult> | null = null
  ): boolean {
    return this.tx(() => {
      const row = this.db
        .prepare(
          `SELECT verdict, check_set_id FROM exam_answers
           WHERE exam_id = ? AND position = ? AND answered_at IS NOT NULL AND verdict IS NOT NULL
             AND (SELECT finished_at FROM exam_sessions WHERE id = ?) IS NOT NULL`
        )
        .get(examId, position, examId) as { verdict: Verdict; check_set_id: string | null } | undefined
      if (!row) return false
      const moves = checkSetId !== null && checkSetId !== row.check_set_id
      const verdictChanged = row.verdict !== verdict
      if (moves) {
        this.db
          .prepare('UPDATE exam_answers SET check_set_id = ?, results_json = ? WHERE exam_id = ? AND position = ?')
          .run(checkSetId, results ? JSON.stringify(results) : null, examId, position)
      }
      if (verdictChanged) {
        this.db
          .prepare(
            `UPDATE exam_answers SET
               adjusted_from = CASE WHEN coalesce(adjusted_from, verdict) = @verdict THEN NULL ELSE coalesce(adjusted_from, verdict) END,
               verdict = @verdict, reason = @reason
             WHERE exam_id = @exam AND position = @position`
          )
          .run({ verdict, reason, exam: examId, position })
        this.rescoreExam(examId)
      }
      return moves || verdictChanged
    })
  }
  private rescoreExam(examId: string): void {
    const { n } = this.db.prepare("SELECT count(*) AS n FROM exam_answers WHERE exam_id = ? AND verdict = 'correct'").get(examId) as { n: number }
    this.db.prepare('UPDATE exam_sessions SET score = ? WHERE id = ? AND finished_at IS NOT NULL').run(n, examId)
  }
  /**
   * Ends the exam: marks unanswered questions wrong and scores the correct answers so far (saved answers are
   * marked afterwards, see recordExamMark). No-op when already finished.
   */
  finishExam(examId: string, finishedAt: string, unansweredReason: string): void {
    this.tx(() => {
      const s = this.getExamSession(examId)
      if (!s || s.finished_at) return
      this.db.prepare("UPDATE exam_answers SET verdict = 'wrong', reason = ? WHERE exam_id = ? AND answered_at IS NULL").run(unansweredReason, examId)
      this.db.prepare('UPDATE exam_sessions SET finished_at = ? WHERE id = ?').run(finishedAt, examId)
      this.rescoreExam(examId)
    })
  }

  // ---------- generation jobs ----------
  enqueueJob(cardId: string): string {
    const t = now()
    const jobId = id()
    this.db
      .prepare(
        `INSERT INTO generation_jobs (id, card_id, status, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?)`
      )
      .run(jobId, cardId, t, t)
    return jobId
  }
  nextQueuedJobs(limit: number): { id: string; card_id: string; attempt: number }[] {
    return this.db
      .prepare("SELECT id, card_id, attempt FROM generation_jobs WHERE status = 'queued' ORDER BY created_at LIMIT ?")
      .all(limit) as any[]
  }
  setJobStatus(jobId: string, status: 'queued' | 'generating' | 'done' | 'failed', error: string | null = null): void {
    this.db
      .prepare(
        `UPDATE generation_jobs SET status = ?, error = ?, attempt = attempt + (CASE WHEN ? = 'generating' THEN 1 ELSE 0 END),
         updated_at = ? WHERE id = ?`
      )
      .run(status, error, status, now(), jobId)
  }
  getJobStatus(jobId: string): 'queued' | 'generating' | 'done' | 'failed' | undefined {
    const r = this.db.prepare('SELECT status FROM generation_jobs WHERE id = ?').get(jobId) as
      | { status: 'queued' | 'generating' | 'done' | 'failed' }
      | undefined
    return r?.status
  }
  /** On boot: anything that was mid-generation goes back to the queue. */
  resetInterruptedJobs(): void {
    this.tx(() => {
      this.db.prepare("UPDATE generation_jobs SET status = 'queued' WHERE status = 'generating'").run()
      this.db.prepare("UPDATE cards SET status = 'queued' WHERE status = 'generating'").run()
    })
  }

  // ---------- settings + secrets ----------
  getSetting<T>(key: string): T | undefined {
    const r = this.db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key) as any
    return r ? (JSON.parse(r.value_json) as T) : undefined
  }
  setSetting(key: string, value: unknown): void {
    this.db
      .prepare(
        'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
      )
      .run(key, JSON.stringify(value))
  }
  getSecret(name: string): Buffer | undefined {
    const r = this.db.prepare('SELECT ciphertext FROM secrets WHERE name = ?').get(name) as any
    return r?.ciphertext
  }
  setSecret(name: string, ciphertext: Buffer): void {
    this.db
      .prepare(
        'INSERT INTO secrets (name, ciphertext) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET ciphertext = excluded.ciphertext'
      )
      .run(name, ciphertext)
  }
  deleteSecret(name: string): void {
    this.db.prepare('DELETE FROM secrets WHERE name = ?').run(name)
  }

  // ---------- media (src/main/services/media.ts) ----------
  getMedia(hash: string): MediaRow | undefined {
    return this.db.prepare('SELECT hash, mime, bytes, created_at FROM media WHERE hash = ?').get(hash) as MediaRow | undefined
  }
  /** Inserts the row, or refreshes an existing row's added time (the sweep's grace counts from the latest add). */
  upsertMedia(row: MediaRow): void {
    this.db
      .prepare(
        'INSERT INTO media (hash, mime, bytes, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET created_at = excluded.created_at'
      )
      .run(row.hash, row.mime, row.bytes, row.created_at)
  }
  listMedia(): MediaRow[] {
    return this.db.prepare('SELECT hash, mime, bytes, created_at FROM media ORDER BY created_at, hash').all() as MediaRow[]
  }
  deleteMedia(hash: string): void {
    this.db.prepare('DELETE FROM media WHERE hash = ?').run(hash)
  }
  /**
   * Every stored text that may reference media, one at a time: card questions and answers, note fields_json (raw
   * JSON) and exam question snapshots. `kind` says which, so note JSON can be read field by field.
   */
  *mediaReferenceTexts(): Generator<{ kind: 'text' | 'note_json'; text: string }> {
    for (const r of this.db.prepare('SELECT question, answer, options_json FROM cards').iterate() as Iterable<{ question: string; answer: string; options_json: string | null }>) {
      yield { kind: 'text', text: r.question }
      yield { kind: 'text', text: r.answer }
      // Multiple-choice options (distractors too): scanned as raw JSON text, like a note that doesn't parse.
      if (r.options_json) yield { kind: 'note_json', text: r.options_json }
    }
    for (const r of this.db.prepare('SELECT fields_json FROM notes').iterate() as Iterable<{ fields_json: string }>) {
      yield { kind: 'note_json', text: r.fields_json }
    }
    for (const r of this.db.prepare('SELECT question, answer_key, mcq_json FROM exam_answers').iterate() as Iterable<{ question: string; answer_key: string; mcq_json: string | null }>) {
      yield { kind: 'text', text: r.question }
      yield { kind: 'text', text: r.answer_key }
      if (r.mcq_json) yield { kind: 'note_json', text: r.mcq_json }
    }
  }
}

/** One stored image (migration 21). */
export interface MediaRow {
  hash: string
  mime: string
  bytes: number
  created_at: string
}
