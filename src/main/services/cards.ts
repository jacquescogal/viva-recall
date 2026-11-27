import { validateCheckSet, type CheckSet } from '@shared/checkSet'
import { validateMcq } from '@shared/mcq'
import { deriveNoteCards, fieldsFromCardText, validateNoteFields } from '@shared/cardNotes'
import type { Card, CardSearchResults, CheckSetRow, McqOptionInput, ImportMode, ImportOptions, ImportPlan, ImportResult, NoteDetail, RegressionResult } from '@shared/types'
import type { Repo } from '../db/repo'
import type { Scheduler } from '../domain/scheduler'
import { localDate, localDayStart } from '../domain/stats'
import { addDays } from '@shared/dates'
import { toCsv } from '../import/csv'
import { parseDelimited, type ParsedFile } from '../import/delimited'
import { ANKI_PATH_SEP, buildPlan, deckKey, deckPathMap, type FullPlan } from '../import/plan'
import type { GenerationQueue } from './generation'
import type { MarkingService } from './marking'

export type SaveChecksResult =
  | { status: 'invalid'; errors: string[] }
  | { status: 'blocked'; regression: RegressionResult }
  | { status: 'saved'; checkSet: CheckSetRow; regression: RegressionResult }

/** Most card matches the Library's panel search lists; the rest are only counted. */
export const CARD_SEARCH_LIMIT = 50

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

  create(deckId: string, question: string, answer: string): Card {
    if (!question.trim() || !answer.trim()) throw new Error('question and answer are required')
    const card = this.repo.createCard(deckId, question.trim(), answer.trim())
    this.queue.enqueue(card.id)
    return this.repo.getCard(card.id)!
  }

  /**
   * A reverse card: one note {front, back} and two free-text cards in the deck (ord 0 asks the front, ord 1 the
   * back), both queued for generation, all in one transaction. Returns the cards in ord order.
   */
  createReverse(deckId: string, front: string, back: string): Card[] {
    const v = validateNoteFields('reverse', { front, back })
    if (!v.ok) throw new Error(v.errors.join('; '))
    if (!this.repo.getDeck(deckId)) throw new Error('deck not found')
    const ids = this.repo.tx(() => {
      const note = this.repo.createNote('reverse', v.value)
      const ids = deriveNoteCards('reverse', v.value).map((d) => this.repo.createCard(deckId, d.question, d.answer, { note: { id: note.id, ord: d.ord } }).id)
      // Last, so nothing can fail after it; generation itself runs only after the commit.
      this.queue.enqueueMany(ids)
      return ids
    })
    return ids.map((cardId) => this.repo.getCard(cardId)!)
  }

  /**
   * Turns a standalone free-text card into ord 0 of a new reverse note (its question is the front, its answer the
   * back), leaving its status, checks, schedule and history alone, and adds a queued ord-1 sibling in its deck.
   * Returns both cards in ord order.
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
   * Replaces a note's fields and re-derives the text of every card it still has, each as `editText` would: checks
   * regenerate, the schedule is kept unless `keepSchedule` is false. Deleted cards are not recreated.
   */
  editNote(noteId: string, fields: Record<string, string>, keepSchedule: boolean): NoteDetail {
    const note = this.repo.getNote(noteId)
    if (!note) throw new Error('This note no longer exists')
    const v = validateNoteFields(note.kind, fields)
    if (!v.ok) throw new Error(v.errors.join('; '))
    const derived = new Map(deriveNoteCards(note.kind, v.value).map((d) => [d.ord, d]))
    const edited: string[] = []
    this.repo.tx(() => {
      this.repo.updateNoteFields(noteId, v.value)
      for (const c of note.cards) {
        const d = derived.get(c.ord)
        if (!d) continue
        this.repo.updateCardText(c.id, d.question, d.answer)
        if (!keepSchedule && this.repo.getFsrsState(c.id)) this.scheduler.resetSchedule(c.id)
        edited.push(c.id)
      }
      this.queue.enqueueMany(edited)
    })
    return this.repo.getNote(noteId)!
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

  /** Multiple-choice cards skip generation: they are saved ready and due now. Nothing is saved if invalid. */
  createMcq(deckId: string, question: string, options: McqOptionInput[]): Card {
    const v = validateMcq(question, options)
    if (!v.ok) throw new Error(v.errors.join('; '))
    if (!this.repo.getDeck(deckId)) throw new Error('deck not found')
    const card = this.repo.tx(() => {
      const c = this.repo.createMcqCard(deckId, v.value.question, v.value.mcq)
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
   * ready and scheduled in either mode, and never queued.
   */
  import(text: string, options: ImportOptions, mode: ImportMode): ImportResult {
    const parsed = parseDelimited(text)
    const created: string[] = []
    const toGenerate: string[] = []
    const deckIds = new Set<string>()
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
        if (c.mcq) {
          const card = this.repo.createMcqCard(deckId, c.question, c.mcq)
          this.scheduler.ensureScheduled(card.id)
          created.push(card.id)
        } else {
          const card = this.repo.createCard(deckId, c.question, c.answer, mode === 'manual' ? { status: 'ready', manualMarking: true } : {})
          if (mode === 'manual') this.scheduler.ensureScheduled(card.id)
          else toGenerate.push(card.id)
          created.push(card.id)
        }
        // The plan's tags are already checked by the tag rules (rowTags); the card is new, so insert is a replace.
        if (c.tags.length) this.repo.insertCardTags(created[created.length - 1], c.tags)
        deckIds.add(deckId)
      }
    })
    // enqueueMany notifies the renderer itself; otherwise notify once for whatever was saved.
    if (toGenerate.length) this.queue.enqueueMany(toGenerate)
    else if (created.length) this.onChange(null)
    return { imported: created.length, deckIds: [...deckIds] }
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
    return buildPlan(parsed, options, { decks: this.repo.listDecks({ includeArchived: true }), questions: this.repo.listQuestions() })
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
