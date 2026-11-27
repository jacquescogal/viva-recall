import { validateCheckSet, type CheckSet } from '@shared/checkSet'
import { validateMcq } from '@shared/mcq'
import { deriveNoteCards, fieldsFromCardText, validateNoteFields, type DerivedCard } from '@shared/cardNotes'
import { clozePassage, parseCloze } from '@shared/cloze'
import { normaliseTags } from '@shared/tags'
import type {
  Card,
  CardStatus,
  CardSearchResults,
  CheckSetRow,
  ClozeEditResult,
  NoteEditResult,
  ClozePreview,
  McqOptionInput,
  ImportMode,
  ImportOptions,
  ImportPlan,
  ImportResult,
  FsrsSettings,
  Grade,
  PackageImportResult,
  NoteCardChanges,
  NoteDetail,
  NoteFields,
  NoteKind,
  RegressionResult
} from '@shared/types'
import type { Repo } from '../db/repo'
import type { Scheduler } from '../domain/scheduler'
import { localDate, localDayStart } from '../domain/stats'
import { addDays } from '@shared/dates'
import { toCsv } from '../import/csv'
import { parseDelimited, type ParsedFile } from '../import/delimited'
import { ANKI_PATH_SEP, buildPlan, deckKey, deckPathMap, questionKey, type FullPlan } from '../import/plan'
import type { PreparedHistory, PreparedPackageImport } from '../import/package/prepare'
import type { GenerationQueue } from './generation'
import type { MarkingService } from './marking'

export type SaveChecksResult =
  | { status: 'invalid'; errors: string[] }
  | { status: 'blocked'; regression: RegressionResult }
  | { status: 'saved'; checkSet: CheckSetRow; regression: RegressionResult }

/** A package import refused because what it was prepared against changed in the meantime. */
export const PACKAGE_CHANGED = 'Your decks or scheduling settings changed while this import was being prepared. Import it again.'

const sameSettings = (a: FsrsSettings, b: FsrsSettings): boolean =>
  a.desiredRetention === b.desiredRetention && a.maximumInterval === b.maximumInterval && a.enableFuzz === b.enableFuzz

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/**
 * A prepared history checked before it is stored (the worker made it, but the database only takes what it should):
 * consistent lengths, string states, grades 1-4, ISO times and whole non-negative durations.
 */
function checkedHistory(h: PreparedHistory): { states: string[]; ratings: Grade[]; reviewedAt: string[]; answerMs: (number | null)[]; dueAt: string } {
  const n = h.ratings.length
  const ok =
    h.states.length === n + 1 &&
    h.reviewedAt.length === n &&
    h.answerMs.length === n &&
    h.states.every((s) => typeof s === 'string') &&
    h.ratings.every((r) => r === 1 || r === 2 || r === 3 || r === 4) &&
    h.reviewedAt.every((t) => typeof t === 'string' && ISO.test(t)) &&
    h.answerMs.every((m) => m === null || (Number.isInteger(m) && m >= 0)) &&
    typeof h.due === 'string' &&
    ISO.test(h.due)
  if (!ok) throw new Error('This deck package’s review history could not be prepared for import.')
  return { states: h.states, ratings: h.ratings, reviewedAt: h.reviewedAt, answerMs: h.answerMs, dueAt: h.due }
}

/** Most card matches the Library's panel search lists; the rest are only counted. */
export const CARD_SEARCH_LIMIT = 50

/** A cloze passage's gaps per number, as a comparable key (hidden text and hint, in order); empty if invalid. */
function gapsByNumber(text: string): Map<number, string> {
  const p = parseCloze(text)
  const out = new Map<number, [string, string | null][]>()
  if (p.ok) for (const g of p.gaps) out.set(g.n, [...(out.get(g.n) ?? []), [g.text, g.hint]])
  return new Map([...out].map(([n, gaps]) => [n, JSON.stringify(gaps)]))
}

export class CardService {
  constructor(
    private repo: Repo,
    private queue: GenerationQueue,
    private marking: MarkingService,
    private scheduler: Scheduler,
    /** Tells the renderer a card changed outside the generation queue. */
    private onChange: (cardId: string | null) => void = () => {},
    private now: () => Date = () => new Date()
  ) {}

  /** A queued free-text card, given `tags` (optional; checked before anything is saved) in the same transaction. */
  create(deckId: string, question: string, answer: string, tags: readonly string[] = []): Card {
    if (!question.trim() || !answer.trim()) throw new Error('question and answer are required')
    const tagList = normaliseTags(tags)
    const card = this.repo.tx(() => {
      const c = this.repo.createCard(deckId, question.trim(), answer.trim())
      if (tagList.length) this.repo.insertCardTags(c.id, tagList)
      return c
    })
    this.queue.enqueue(card.id)
    return this.repo.getCard(card.id)!
  }

  /**
   * A reverse card: one note {front, back} and two free-text cards in the deck (ord 0 asks the front, ord 1 the
   * back), both queued for generation and each given `tags` (optional), all in one transaction. Returns the cards in
   * ord order.
   */
  createReverse(deckId: string, front: string, back: string, tags: readonly string[] = []): Card[] {
    const v = validateNoteFields('reverse', { front, back })
    if (!v.ok) throw new Error(v.errors.join('; '))
    const tagList = normaliseTags(tags)
    if (!this.repo.getDeck(deckId)) throw new Error('deck not found')
    const ids = this.repo.tx(() => {
      const note = this.repo.createNote('reverse', v.value)
      const ids = deriveNoteCards('reverse', v.value).map((d) => this.repo.createCard(deckId, d.question, d.answer, { note: { id: note.id, ord: d.ord } }).id)
      if (tagList.length) for (const id of ids) this.repo.insertCardTags(id, tagList)
      // Last, so nothing can fail after it; generation itself runs only after the commit.
      this.queue.enqueueMany(ids)
      return ids
    })
    return ids.map((cardId) => this.repo.getCard(cardId)!)
  }

  /**
   * Turns a standalone free-text card into ord 0 of a new reverse note (its question is the front, its answer the
   * back), leaving its status, checks, schedule and history alone, and adds a queued ord-1 sibling in its deck with
   * the card's tags. Returns both cards in ord order.
   */
  addReverse(cardId: string): Card[] {
    const ids = this.repo.tx(() => {
      const card = this.repo.getCard(cardId)
      if (!card) throw new Error('card not found')
      if (card.kind === 'mcq') throw new Error('Multiple-choice cards can’t have a reverse card')
      if (card.note) throw new Error('This card already belongs to a note')
      const v = validateNoteFields('reverse', { front: card.question, back: card.answer })
      if (!v.ok) throw new Error(v.errors.join('; '))
      const note = this.repo.createNote('reverse', v.value)
      this.repo.setCardNote(cardId, note.id, 0)
      const reverse = deriveNoteCards('reverse', v.value).find((d) => d.ord === 1)!
      const sibling = this.repo.createCard(card.deck_id, reverse.question, reverse.answer, { note: { id: note.id, ord: 1 } })
      // The note's cards share the card's tags from the start.
      const tags = this.repo.cardTags(cardId)
      if (tags.length) this.repo.insertCardTags(sibling.id, tags)
      this.queue.enqueueMany([sibling.id])
      return [cardId, sibling.id]
    })
    return ids.map((id) => this.repo.getCard(id)!)
  }

  /** A note with its fields and cards, or null. */
  getNote(noteId: string): NoteDetail | null {
    return this.repo.getNote(noteId) ?? null
  }

  /**
   * Replaces a note's fields and re-derives its cards' text, each changed card as `editText` would: checks
   * regenerate, the schedule is kept unless `keepSchedule` is false. A reverse note re-derives every card it still
   * has; a cloze note leaves unchanged cards alone, creates cards for new gap numbers and deletes removed numbers'
   * cards (see `editCloze`). Cards deleted on their own are not recreated.
   */
  editNote(noteId: string, fields: Record<string, string>, keepSchedule: boolean): NoteDetail {
    return this.reviseNote(noteId, fields, keepSchedule).note
  }

  /**
   * Cloze cards: one cloze note {text, extra} and one queued free-text card per gap number (ord = the number) in the
   * deck, each given `tags`, all in one transaction. Passage rules in `src/shared/cloze.ts`; an invalid passage, tag
   * list or deck saves nothing. Returns the cards in ord order.
   */
  createCloze(deckId: string, text: string, extra: string, tags: readonly string[] = []): Card[] {
    const v = validateNoteFields('cloze', { text, extra })
    if (!v.ok) throw new Error(v.errors.join('; '))
    const tagList = normaliseTags(tags)
    if (!this.repo.getDeck(deckId)) throw new Error('deck not found')
    const ids = this.repo.tx(() => {
      const ids = this.insertClozeNote(deckId, v.value)
      if (tagList.length) this.repo.insertTagsOn(ids, tagList)
      this.queue.enqueueMany(ids)
      return ids
    })
    return ids.map((cardId) => this.repo.getCard(cardId)!)
  }

  /**
   * Saves a cloze note from validated fields and one card per gap number in the deck (ord = the number), created
   * with `cardOpts`; returns the card ids in ord order. No tags, no enqueue, no transaction of its own: callers
   * (createCloze, import) do those.
   */
  private insertClozeNote(deckId: string, fields: NoteFields, cardOpts: { status?: CardStatus; manualMarking?: boolean } = {}): string[] {
    const note = this.repo.createNote('cloze', fields)
    return deriveNoteCards('cloze', fields).map((d) => this.repo.createCard(deckId, d.question, d.answer, { ...cardOpts, note: { id: note.id, ord: d.ord } }).id)
  }

  /**
   * The cards a passage would make and its filled passage, saving nothing. With `noteId` (a cloze note), also what
   * `editCloze` with this passage would do to that note's cards; without, every ord is `added`. Throws the same
   * readable error as `createCloze` for an invalid passage.
   */
  previewCloze(text: string, noteId?: string | null): ClozePreview {
    const v = validateNoteFields('cloze', { text, extra: '' })
    if (!v.ok) throw new Error(v.errors.join('; '))
    const cards = deriveNoteCards('cloze', v.value)
    const passage = clozePassage(v.value.text)
    if (!noteId) return { cards, passage, added: cards.map((c) => c.ord), changed: [], unchanged: [], removed: [] }
    const note = this.requireNote(noteId, 'cloze')
    return { cards, passage, ...this.noteChanges(note, { ...note.fields, text: v.value.text }).changes }
  }

  /**
   * Saves a cloze note's new passage and extra. Cards whose own gaps (hidden text and hint) are unchanged keep their
   * checks, status and schedule, their question following the new passage; cards whose gaps changed get the new text and
   * regenerate (schedule kept unless `keepSchedule` is false); gap numbers new since the previous passage get queued
   * cards (in the deck, and with the tags, of the note's lowest-ord card); removed numbers' cards are deleted. One
   * transaction; `previewCloze` reports the same changes beforehand.
   */
  editCloze(noteId: string, text: string, extra: string, keepSchedule: boolean): ClozeEditResult {
    return this.reviseNote(noteId, { text, extra }, keepSchedule, 'cloze')
  }

  private requireNote(noteId: string, kind?: NoteKind): NoteDetail {
    const note = this.repo.getNote(noteId)
    if (!note) throw new Error('This note no longer exists')
    if (kind && note.kind !== kind) throw new Error(`This is not a ${kind} note`)
    return note
  }

  /**
   * What new fields would do to a note's cards. Removed: cards whose ord the fields no longer derive. Added: derived
   * ords the previous fields did not derive (so a card deleted on its own is not recreated). Changed/unchanged: the
   * rest. When every card would be removed, every derived ord without a card is added instead, so an edit never
   * deletes the note with its last card. A cloze card is unchanged while its own gaps (hidden text and hint, in order) are; its question then only
   * follows the passage around them, which needs no new checks. Every card of a reverse note counts as changed.
   */
  private noteChanges(note: NoteDetail, fields: NoteFields): { derived: Map<number, DerivedCard>; changes: NoteCardChanges } {
    const derived = new Map(deriveNoteCards(note.kind, fields).map((d) => [d.ord, d]))
    let before: Set<number>
    try {
      before = new Set(deriveNoteCards(note.kind, note.fields).map((d) => d.ord))
    } catch {
      before = new Set()
    }
    const have = new Set(note.cards.map((c) => c.ord))
    const changes: NoteCardChanges = { added: [], changed: [], unchanged: [], removed: [] }
    const oldGaps = note.kind === 'cloze' ? gapsByNumber(note.fields.text) : null
    const newGaps = note.kind === 'cloze' ? gapsByNumber(fields.text) : null
    for (const c of note.cards) {
      if (!derived.has(c.ord)) changes.removed.push(c.ord)
      else {
        const same = oldGaps && newGaps && oldGaps.get(c.ord) !== undefined && oldGaps.get(c.ord) === newGaps.get(c.ord)
        ;(same ? changes.unchanged : changes.changed).push(c.ord)
      }
    }
    // If no card would remain, every derived ord without a card is added, so the note keeps its passage's cards.
    const noneLeft = changes.removed.length === note.cards.length
    for (const ord of derived.keys()) if ((noneLeft || !before.has(ord)) && !have.has(ord)) changes.added.push(ord)
    changes.added.sort((a, b) => a - b)
    return { derived, changes }
  }

  /** Saves a note's fields and applies `noteChanges`, in one transaction that also reads the note. */
  private reviseNote(noteId: string, fields: Record<string, string>, keepSchedule: boolean, kind?: NoteKind): NoteEditResult {
    const { saved, changes, queued, refreshed } = this.repo.tx(() => {
      let refreshed = 0
      const note = this.requireNote(noteId, kind)
      const v = validateNoteFields(note.kind, fields)
      if (!v.ok) throw new Error(v.errors.join('; '))
      const { derived, changes } = this.noteChanges(note, v.value)
      const idAt = new Map(note.cards.map((c) => [c.ord, c.id]))
      const toQueue: string[] = []
      this.repo.updateNoteFields(noteId, v.value)
      // Unchanged cloze cards keep their checks, status and schedule; only the passage around their gaps is refreshed.
      for (const ord of changes.unchanged) {
        const cardId = idAt.get(ord)!
        const d = derived.get(ord)!
        const card = this.repo.getCard(cardId)
        if (card && (card.question !== d.question || card.answer !== d.answer)) {
          this.repo.updateCardText(cardId, d.question, d.answer)
          refreshed++
        }
      }
      for (const ord of changes.changed) {
        const cardId = idAt.get(ord)!
        const d = derived.get(ord)!
        this.repo.updateCardText(cardId, d.question, d.answer)
        if (!keepSchedule && this.repo.getFsrsState(cardId)) this.scheduler.resetSchedule(cardId)
        toQueue.push(cardId)
      }
      if (changes.added.length) {
        const base = note.cards[0] && this.repo.getCard(note.cards[0].id)
        if (!base) throw new Error('This note has no cards')
        const tags = this.repo.cardTags(base.id)
        for (const ord of changes.added) {
          const d = derived.get(ord)!
          const card = this.repo.createCard(base.deck_id, d.question, d.answer, { note: { id: noteId, ord } })
          if (tags.length) this.repo.insertCardTags(card.id, tags)
          toQueue.push(card.id)
        }
      }
      // After any additions, so the note never loses its last card part-way.
      for (const ord of changes.removed) this.repo.deleteCard(idAt.get(ord)!)
      // The note goes with its last card; an edit must never do that, so refuse (and roll back) rather than lose it.
      const saved = this.repo.getNote(noteId)
      if (!saved) throw new Error('This edit would leave the note with no cards')
      // Last, so nothing can fail after it; generation itself runs only after the commit.
      this.queue.enqueueMany(toQueue)
      return { saved, changes, queued: toQueue.length, refreshed }
    })
    // enqueueMany notifies the renderer itself; otherwise notify once for deleted or refreshed cards.
    if (!queued && (changes.removed.length || refreshed)) this.onChange(null)
    return { note: saved, ...changes }
  }

  /**
   * The Library panel's card search: cards whose question, answer or option text contains the trimmed query
   * literally (see Repo.searchCards), outside effectively archived decks unless `includeArchived`; at most
   * CARD_SEARCH_LIMIT, with the count of the rest. A blank query matches nothing.
   */
  search(query: string, opts: { includeArchived?: boolean } = {}): CardSearchResults {
    return this.repo.searchCards(query.trim(), { includeArchived: opts.includeArchived, limit: CARD_SEARCH_LIMIT })
  }

  /** Moves cards to another deck, keeping all their history and schedules. */
  move(cardIds: string[], deckId: string): void {
    this.repo.moveCards(cardIds, deckId)
    this.onChange(null)
  }

  /**
   * Suspends cards (`on`, recorded as suspended by the learner, also over a leech suspension) or unsuspends them,
   * whatever the reason. Schedules and history are kept, so an unsuspended card is due by the schedule it had.
   */
  suspend(cardIds: string[], on: boolean): void {
    this.repo.setSuspended(cardIds, on ? 'user' : null)
    this.onChange(null)
  }

  /** Buries cards until the start of the next local day; `tz` is the renderer's `getTimezoneOffset()`. */
  bury(cardIds: string[], tz: number): void {
    const until = new Date(localDayStart(addDays(localDate(this.now(), tz), 1), tz)).toISOString()
    this.repo.setBuried(cardIds, until)
    this.onChange(null)
  }

  /** Ends the cards' burial now, so they are due again by their schedules. */
  unbury(cardIds: string[]): void {
    this.repo.setBuried(cardIds, null)
    this.onChange(null)
  }

  /** Copies a card into a deck with a fresh schedule due now; a copy still awaiting checks is queued. */
  duplicate(cardId: string, deckId: string): Card {
    const copy = this.repo.tx(() => {
      const c = this.repo.duplicateCard(cardId, deckId)
      if (c.status === 'ready' || this.repo.getFsrsState(cardId)) this.scheduler.ensureScheduled(c.id)
      return c
    })
    if (copy.status === 'queued' && copy.kind !== 'mcq') this.queue.enqueue(copy.id)
    else this.onChange(copy.id)
    return this.repo.getCard(copy.id)!
  }

  /**
   * Multiple-choice cards skip generation: they are saved ready and due now, given `tags` (optional). Nothing is saved
   * if invalid.
   */
  createMcq(deckId: string, question: string, options: McqOptionInput[], tags: readonly string[] = []): Card {
    const v = validateMcq(question, options)
    if (!v.ok) throw new Error(v.errors.join('; '))
    const tagList = normaliseTags(tags)
    if (!this.repo.getDeck(deckId)) throw new Error('deck not found')
    const card = this.repo.tx(() => {
      const c = this.repo.createMcqCard(deckId, v.value.question, v.value.mcq)
      if (tagList.length) this.repo.insertCardTags(c.id, tagList)
      this.scheduler.ensureScheduled(c.id)
      return c
    })
    this.onChange(card.id)
    return this.repo.getCard(card.id)!
  }

  /** Replaces a multiple-choice card's question and options; the schedule and history are kept. */
  editMcq(cardId: string, question: string, options: McqOptionInput[]): Card {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    if (card.kind !== 'mcq') throw new Error('This card is not multiple choice')
    const v = validateMcq(question, options)
    if (!v.ok) throw new Error(v.errors.join('; '))
    this.repo.updateMcqCard(cardId, v.value.question, v.value.mcq)
    this.onChange(cardId)
    return this.repo.getCard(cardId)!
  }

  private requireFree(cardId: string): void {
    if (this.repo.getCard(cardId)?.kind === 'mcq') throw new Error('Multiple-choice cards have no generated checks')
  }

  /** The preview of an import: everything but the full card list. */
  previewImport(text: string, options: ImportOptions): ImportPlan {
    const { cards: _cards, ...plan } = this.planImport(parseDelimited(text), options)
    return plan
  }

  /**
   * Imports in one transaction, re-planning against current data so cards or decks added since the
   * preview are respected. Generation is queued only after the commit. Multiple-choice rows are saved
   * ready and scheduled in either mode, and never queued. A cloze row saves a cloze note and one card per gap
   * number, each following the mode like any free-text card.
   */
  import(text: string, options: ImportOptions, mode: ImportMode): ImportResult {
    const parsed = parseDelimited(text)
    const created: string[] = []
    const toGenerate: string[] = []
    const deckIds = new Set<string>()
    /** Card ids by their identical tag list, so each list is written with one batch insert. */
    const byTags = new Map<string, { tags: string[]; ids: string[] }>()
    this.repo.tx(() => {
      const plan = this.planImport(parsed, options)
      if (plan.needsFallback) throw new Error('Choose a deck for rows without one')
      // New levels by their parent and path key, so each is created once, nested under the level above.
      const newDecks = new Map<string, string>()
      for (const c of plan.cards) {
        let deckId = c.deckId
        if (!deckId) {
          if (!c.newDeck) throw new Error('Choose a deck for rows without one')
          let parentId = c.newDeck.parentId
          let key = parentId ?? ''
          for (const name of c.newDeck.names) {
            key += `\u0000${deckKey(name)}`
            let levelId = newDecks.get(key)
            if (!levelId) {
              levelId = this.repo.createDeck(name, parentId).id
              newDecks.set(key, levelId)
            }
            parentId = levelId
          }
          deckId = parentId!
        }
        const manual = mode === 'manual' ? ({ status: 'ready', manualMarking: true } as const) : {}
        let ids: string[]
        if (c.mcq) {
          const card = this.repo.createMcqCard(deckId, c.question, c.mcq)
          this.scheduler.ensureScheduled(card.id)
          ids = [card.id]
        } else {
          // The plan validated a cloze row's fields as createCloze does; the import re-plans inside this transaction.
          ids = c.cloze ? this.insertClozeNote(deckId, { text: c.question, extra: c.answer }, manual) : [this.repo.createCard(deckId, c.question, c.answer, manual).id]
          if (mode === 'manual') for (const cardId of ids) this.scheduler.ensureScheduled(cardId)
          else toGenerate.push(...ids)
        }
        created.push(...ids)
        // The plan's tags are already checked by the tag rules (rowTags); the cards are new, so insert is a replace.
        if (c.tags.length) {
          const key = c.tags.join('\u0000')
          const group = byTags.get(key) ?? { tags: c.tags, ids: [] }
          group.ids.push(...ids)
          byTags.set(key, group)
        }
        deckIds.add(deckId)
      }
      for (const group of byTags.values()) this.repo.insertTagsOn(group.ids, group.tags)
    })
    // enqueueMany notifies the renderer itself; otherwise notify once for whatever was saved.
    if (toGenerate.length) this.queue.enqueueMany(toGenerate)
    else if (created.length) this.onChange(null)
    return { imported: created.length, deckIds: [...deckIds] }
  }

  /**
   * Commits a prepared deck package import (see `preparePackageImport`) in one transaction, re-checked against the
   * decks and questions stored now: a target deck that no longer exists refuses the import; a new deck level whose
   * name now exists under its parent is used, not created again; a question already in its final deck (or earlier in
   * this import) is skipped as a duplicate. Each card is a standalone free card (no note, no sibling) with its tags and
   * suspension; manual mode saves it ready and manually marked, generate mode queued (generation is queued after the
   * commit, as `import` does). With `history` and a prepared history, its 'imported' review-log entries and schedule
   * are written, after checking it was replayed with the retention and settings that apply now (`fsrs`, the current
   * global settings); otherwise the card starts new. Anything thrown rolls the whole import back.
   */
  importPackage(prepared: PreparedPackageImport, options: { mode: ImportMode; history: boolean; fsrs: FsrsSettings }): PackageImportResult {
    const history = options.history && prepared.history
    const created: string[] = []
    const toGenerate: string[] = []
    const deckIds = new Set<string>()
    let duplicates = 0
    let suspendedCount = 0
    let reviews = 0
    let reviewsDropped = 0
    this.repo.tx(() => {
      if (prepared.needsFallback) throw new Error('Choose a deck for notes without one')
      if (history && !sameSettings(prepared.fsrs, options.fsrs)) throw new Error(PACKAGE_CHANGED)
      const decks = this.repo.listDecks({ includeArchived: true })
      const known = new Set(decks.map((d) => d.id))
      const childKey = (parentId: string | null, name: string) => `${parentId ?? ''}\u0000${deckKey(name)}`
      const byKey = new Map(decks.map((d) => [childKey(d.parent_id ?? null, d.name), d.id]))
      const seen = new Set(this.repo.listQuestions().map((q) => `${q.deck_id}\u0000${questionKey(q.question)}`))
      const retention = new Map<string, number>()
      const retentionOf = (deckId: string): number => {
        let r = retention.get(deckId)
        if (r === undefined) {
          r = this.repo.deckRetention(deckId)?.value ?? options.fsrs.desiredRetention
          retention.set(deckId, r)
        }
        return r
      }
      const suspended: string[] = []
      /** Card ids by their identical tag list, so each list is written with one batch insert. */
      const byTags = new Map<string, { tags: string[]; ids: string[] }>()
      const manual = options.mode === 'manual'

      for (const c of prepared.cards) {
        let deckId = c.deckId
        if (deckId) {
          if (!known.has(deckId)) throw new Error(PACKAGE_CHANGED)
        } else {
          if (!c.newDeck) throw new Error('Choose a deck for notes without one')
          let parentId = c.newDeck.parentId
          if (parentId && !known.has(parentId)) throw new Error(PACKAGE_CHANGED)
          for (const name of c.newDeck.names) {
            const key = childKey(parentId, name)
            let levelId = byKey.get(key)
            if (!levelId) {
              levelId = this.repo.createDeck(name, parentId).id
              byKey.set(key, levelId)
              known.add(levelId)
            }
            parentId = levelId
          }
          deckId = parentId!
        }
        const dupKey = `${deckId}\u0000${questionKey(c.question)}`
        if (seen.has(dupKey)) {
          duplicates++
          continue
        }
        seen.add(dupKey)
        const cardId = this.repo.insertImportedCard(deckId, c.question, c.answer, { status: manual ? 'ready' : 'queued', manualMarking: manual })
        if (history && c.history) {
          if (c.retention !== retentionOf(deckId)) throw new Error(PACKAGE_CHANGED)
          const h = checkedHistory(c.history)
          this.repo.insertImportedHistory(cardId, h)
          reviews += h.ratings.length
          reviewsDropped += c.history.dropped
        } else if (manual) this.scheduler.ensureScheduled(cardId)
        if (!manual) toGenerate.push(cardId)
        if (c.suspended) suspended.push(cardId)
        if (c.tags.length) {
          const key = c.tags.join('\u0000')
          const group = byTags.get(key) ?? { tags: c.tags, ids: [] }
          group.ids.push(cardId)
          byTags.set(key, group)
        }
        created.push(cardId)
        deckIds.add(deckId)
      }
      for (const group of byTags.values()) this.repo.insertTagsOn(group.ids, group.tags)
      if (suspended.length) this.repo.setSuspended(suspended, 'user')
      suspendedCount = suspended.length
    })
    if (toGenerate.length) this.queue.enqueueMany(toGenerate)
    else if (created.length) this.onChange(null)
    return { imported: created.length, deckIds: [...deckIds], duplicates, suspended: suspendedCount, reviews, reviewsDropped, images: prepared.images.length }
  }

  /**
   * CSV of the given cards, in the given order, with each deck as its `::` path and a `tags` column when any card
   * has tags; ids of deleted cards are ignored.
   */
  exportCsv(cardIds: string[]): { csv: string; count: number } {
    const deckNames = deckPathMap(this.repo.listDecks({ includeArchived: true }), ANKI_PATH_SEP)
    const cards = cardIds.flatMap((id) => {
      const c = this.repo.getCard(id)
      if (!c) return []
      const options = c.kind === 'mcq' && c.mcq ? c.mcq.options : undefined
      return [{ deck: deckNames.get(c.deck_id) ?? '', question: c.question, answer: c.answer, options, tags: c.tags }]
    })
    return { csv: toCsv(cards), count: cards.length }
  }

  private planImport(parsed: ParsedFile, options: ImportOptions): FullPlan {
    return buildPlan(parsed, options, {
      decks: this.repo.listDecks({ includeArchived: true }),
      questions: this.repo.listQuestions(),
      clozePassages: this.repo.listClozePassages()
    })
  }

  regenerate(cardId: string): void {
    this.requireFree(cardId)
    this.queue.enqueue(cardId)
  }

  /**
   * Editing question/answer always regenerates checks; the schedule is kept unless reset. A reverse card's edit
   * becomes an edit of its note (its sibling follows); cards of other note kinds are edited through their note only.
   */
  editText(cardId: string, question: string, answer: string, keepSchedule: boolean): void {
    this.requireFree(cardId)
    const note = this.repo.getCard(cardId)?.note
    if (note) {
      const fields = fieldsFromCardText(note.kind, note.ord, question, answer)
      if (!fields) throw new Error('Edit this card’s note instead')
      this.editNote(note.id, fields, keepSchedule)
      return
    }
    this.repo.updateCardText(cardId, question.trim(), answer.trim())
    if (!keepSchedule && this.repo.getFsrsState(cardId)) this.scheduler.resetSchedule(cardId)
    this.queue.enqueue(cardId)
  }

  /**
   * An appeal's clarified question for a card whose new checks are already saved: the card's question becomes
   * `question` without regenerating it. A reverse card's note takes the matching field, and its siblings get the
   * re-derived text and regenerate (schedules kept), so the note and its cards stay in step. Refused for cards of
   * other note kinds (a cloze gap's question comes from its whole passage).
   */
  clarifyQuestion(cardId: string, question: string): void {
    this.repo.tx(() => {
      const card = this.repo.getCard(cardId)
      if (!card) throw new Error('card not found')
      const fields = this.clarifiedNoteFields(card, question)
      if (!card.note || !fields) {
        this.repo.updateCardText(cardId, question.trim(), card.answer)
        return
      }
      const note = this.requireNote(card.note.id)
      this.repo.updateNoteFields(note.id, fields)
      const derived = new Map(deriveNoteCards(note.kind, fields).map((d) => [d.ord, d]))
      const toQueue: string[] = []
      for (const c of note.cards) {
        const d = derived.get(c.ord)
        if (!d) continue
        this.repo.updateCardText(c.id, d.question, d.answer)
        if (c.id !== cardId) toQueue.push(c.id)
      }
      // Last, so nothing can fail after it; generation itself runs only after the commit.
      this.queue.enqueueMany(toQueue)
    })
  }

  /**
   * The note fields `clarifyQuestion` would save for `card` with this question, or null for a standalone card.
   * Throws a readable error, changing nothing, when the card's note can't take it (a cloze card, or fields that break
   * the note's rules), so a caller can refuse before saving anything else.
   */
  clarifiedNoteFields(card: Pick<Card, 'note' | 'answer'>, question: string): NoteFields | null {
    if (!card.note) return null
    const fields = fieldsFromCardText(card.note.kind, card.note.ord, question.trim(), card.answer)
    if (!fields) throw new Error('This card’s question comes from its note: edit the note instead')
    const v = validateNoteFields(card.note.kind, fields)
    if (!v.ok) throw new Error(v.errors.join('; '))
    return v.value
  }

  async setManual(cardId: string, manual: boolean): Promise<void> {
    try {
      await this.applyManual(cardId, manual)
    } finally {
      this.onChange(cardId)
    }
  }

  private async applyManual(cardId: string, manual: boolean): Promise<void> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    this.repo.setManualMarking(cardId, manual)
    // Multiple-choice cards have no generated checks, so the toggle never touches status or the queue.
    if (card.kind === 'mcq') return
    if (manual) {
      if (card.status === 'needs_attention' || card.status === 'ready') {
        this.repo.setCardStatus(cardId, 'ready')
        this.scheduler.ensureScheduled(cardId)
      }
      return
    }
    const active = this.repo.activeCheckSet(cardId)
    if (!active) return this.queue.enqueue(cardId)
    if (active.markability_passed === true && !active.json.quality_warnings.length && !active.json.accuracy_warnings.length) {
      this.repo.setCardStatus(cardId, 'ready')
      return
    }
    await this.queue.assess(cardId, active.id)
  }

  /**
   * Regression gate for user (or appeal) edits: every bank entry is marked under the draft.
   * Activation is blocked on any disagreement unless saveAnyway, which is recorded on the version.
   */
  async saveChecks(
    cardId: string,
    draft: unknown,
    opts: { saveAnyway?: boolean; author?: 'user' | 'appeal_agent'; fixType?: CheckSetRow['fix_type']; extraBank?: { answer: string; expected_verdict: 'correct' | 'wrong' }[] } = {}
  ): Promise<SaveChecksResult> {
    const v = validateCheckSet(draft)
    if (!v.ok) return { status: 'invalid', errors: v.errors }
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    const active = this.repo.activeCheckSet(cardId)
    const bank = [
      ...this.repo.listBank(cardId),
      ...(opts.extraBank ?? []).map((b, i) => ({ id: `new${i}`, answer: b.answer, expected_verdict: b.expected_verdict, source: 'appeal' as const }))
    ]
    const regression = await this.marking.regression(card.question, v.value, bank, active?.json)
    if (!regression.passed && !opts.saveAnyway) return { status: 'blocked', regression }
    const row = this.activate(cardId, v.value, active?.id ?? null, {
      author: opts.author ?? 'user',
      fixType: opts.fixType ?? null,
      savedAnyway: !regression.passed
    })
    // Seeded entries are part of the bank, so the gate result is also the markability result.
    const seededPassed = regression.entries.filter((e) => e.entry.source === 'seeded').every((e) => e.agrees)
    this.repo.setMarkability(row.id, seededPassed, {
      passed: seededPassed,
      entries: regression.entries.filter((e) => e.entry.source === 'seeded')
    })
    const fresh = this.repo.getCard(cardId)!
    if (fresh.status === 'needs_attention' && seededPassed && !v.value.quality_warnings.length && !v.value.accuracy_warnings.length) {
      this.repo.setCardStatus(cardId, 'ready')
      this.scheduler.ensureScheduled(cardId)
    }
    return { status: 'saved', checkSet: this.repo.getCheckSet(row.id)!, regression }
  }

  activate(
    cardId: string,
    cs: CheckSet,
    parentId: string | null,
    o: { author: 'user' | 'appeal_agent' | 'generator'; fixType: CheckSetRow['fix_type']; savedAnyway: boolean }
  ): CheckSetRow {
    return this.repo.tx(() => {
      const row = this.repo.insertCheckSet({
        card_id: cardId,
        parent_id: parentId,
        author: o.author,
        fix_type: o.fixType,
        json: cs,
        saved_anyway: o.savedAnyway
      })
      this.repo.setActiveCheckSet(cardId, row.id)
      return row
    })
  }
}
