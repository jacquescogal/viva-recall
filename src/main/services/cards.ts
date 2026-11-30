import { validateCheckSet, type CheckSet } from '@shared/checkSet'
import { validateMcq } from '@shared/mcq'
import { normaliseTags } from '@shared/tags'
import type {
  Card,
  CardSearchResults,
  CheckSetRow,
  CreateCardOptions,
  McqOptionInput,
  ImportMode,
  ImportOptions,
  ImportPlan,
  ImportResult,
  FsrsSettings,
  Grade,
  PackageImportResult,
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
import { IMAGE_ANSWER_REASON, type GenerationQueue } from './generation'
import { NO_CHECKS_REASON, UNTESTED_CHECKS_REASON } from '@shared/types'
import type { MarkingService } from './marking'
import { hasTextBesideImages } from '../prompts/modelText'

export type SaveChecksResult =
  | { status: 'invalid'; errors: string[] }
  | { status: 'blocked'; regression: RegressionResult }
  | { status: 'saved'; checkSet: CheckSetRow; regression: RegressionResult }

/** A package import refused because what it was prepared against changed in the meantime. */
export const PACKAGE_CHANGED = 'Your decks or scheduling settings changed while this import was being prepared. Import it again.'

const sameSettings = (a: FsrsSettings, b: FsrsSettings): boolean =>
  a.desiredRetention === b.desiredRetention && a.maximumInterval === b.maximumInterval && a.enableFuzz === b.enableFuzz

/** A free-text card saved for self-marking: ready, manual marking on, never queued (Write cards and manual imports). */
const MANUAL_READY = { status: 'ready', manualMarking: true } as const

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

  /**
   * A queued free-text card, given `tags` (optional; checked before anything is saved) in the same transaction. With
   * `opts.manual` it is saved self-marked instead, as a manual import saves it: ready, manual marking on and scheduled
   * due now in that transaction, and never queued. With `opts.variants` its reworded questions are written too: by its
   * generation job once the checks are ready, or for a self-marked card by one background generator call on its own.
   */
  create(deckId: string, question: string, answer: string, tags: readonly string[] = [], opts: CreateCardOptions = {}): Card {
    if (!question.trim() || !answer.trim()) throw new Error('question and answer are required')
    const tagList = normaliseTags(tags)
    const manual = opts.manual === true
    const card = this.repo.tx(() => {
      const c = this.repo.createCard(deckId, question.trim(), answer.trim(), manual ? MANUAL_READY : {})
      if (tagList.length) this.repo.insertCardTags(c.id, tagList)
      if (manual) this.scheduler.ensureScheduled(c.id)
      return c
    })
    const variants = opts.variants === true
    // Enqueue notifies the renderer itself; a self-marked card is not queued, so notify here.
    if (manual) {
      this.onChange(card.id)
      if (variants) this.queue.writeVariantsOnly(card.id)
    } else this.queue.enqueue(card.id, { variants })
    return this.repo.getCard(card.id)!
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
   * ready and scheduled in either mode, and never queued. Cloze and reverse rows are never planned (see buildPlan).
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
        const manual = mode === 'manual' ? MANUAL_READY : {}
        let cardId: string
        if (c.mcq) {
          cardId = this.repo.createMcqCard(deckId, c.question, c.mcq).id
          this.scheduler.ensureScheduled(cardId)
        } else {
          cardId = this.repo.createCard(deckId, c.question, c.answer, manual).id
          if (mode === 'manual') this.scheduler.ensureScheduled(cardId)
          else toGenerate.push(cardId)
        }
        created.push(cardId)
        // The plan's tags are already checked by the tag rules (rowTags); the cards are new, so insert is a replace.
        if (c.tags.length) {
          const key = c.tags.join('\u0000')
          const group = byTags.get(key) ?? { tags: c.tags, ids: [] }
          group.ids.push(cardId)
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
   * this import) is skipped as a duplicate. Each card is a standalone free card with its tags and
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
        const cardId = this.repo.insertImportedCard(deckId, c.question, c.answer, manual ? MANUAL_READY : { status: 'queued', manualMarking: false })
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
      questions: this.repo.listQuestions()
    })
  }

  regenerate(cardId: string): void {
    this.requireFree(cardId)
    this.queue.enqueue(cardId)
  }

  /**
   * Editing question/answer regenerates checks; the schedule is kept unless reset. A card switched to manual
   * marking only because its answer was an image goes back to generated checks once the answer has text again.
   * A ready self-marked card (manual marking still on) is not regenerated: that would be a model call the learner
   * didn't ask for. Its checks, written for the old text, stop being active, so after turning self-marking off the card
   * needs new ones (Regenerate checks). A self-marked card that is not ready yet (queued, generating or failed) is queued as before.
   * Either way its reworded questions go stale (updateCardText).
   */
  editText(cardId: string, question: string, answer: string, keepSchedule: boolean): void {
    this.requireFree(cardId)
    const before = this.repo.getCard(cardId)
    this.repo.updateCardText(cardId, question.trim(), answer.trim())
    const imageOnly = before?.manual_marking && before.status_reason === IMAGE_ANSWER_REASON
    if (imageOnly && hasTextBesideImages(answer)) this.repo.setManualMarking(cardId, false)
    if (!keepSchedule && this.repo.getFsrsState(cardId)) this.scheduler.resetSchedule(cardId)
    if (before?.status === 'ready' && this.repo.getCard(cardId)?.manual_marking && !imageOnly) {
      if (before && (before.question !== question.trim() || before.answer !== answer.trim())) this.repo.setActiveCheckSet(cardId, null)
      this.onChange(cardId)
      return
    }
    this.queue.enqueue(cardId)
  }

  /** An appeal's clarified question for a card whose new checks are already saved: the card's question becomes `question` without regenerating it. */
  clarifyQuestion(cardId: string, question: string): void {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    this.repo.updateCardText(cardId, question.trim(), card.answer)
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
    // Turning self-marking off makes no model call: no generation and no markability test. A card whose checks are
    // ready to mark with becomes ready; any other needs attention, and its checks are written (and tested) only when
    // the learner presses Regenerate checks. A card still queued or generating keeps its status, as does a failed one
    // with no checks (it already says so).
    if (card.status === 'queued' || card.status === 'generating') return
    const active = this.repo.activeCheckSet(cardId)
    if (!active) return card.status === 'failed' ? undefined : this.repo.setCardStatus(cardId, 'needs_attention', NO_CHECKS_REASON)
    const { accuracy_warnings: accuracy, quality_warnings: quality } = active.json
    if (accuracy.length) return this.repo.setCardStatus(cardId, 'needs_attention', `Your answer may be wrong: ${accuracy.join(' ')}`)
    if (active.markability_passed !== true) return this.repo.setCardStatus(cardId, 'needs_attention', UNTESTED_CHECKS_REASON)
    if (quality.length) return this.repo.setCardStatus(cardId, 'needs_attention', `Question may be hard to mark: ${quality.join('; ')}`)
    this.repo.setCardStatus(cardId, 'ready')
  }

  /**
   * Regression gate for user (or appeal) edits: every bank entry is marked under the draft.
   * Activation is blocked on any disagreement unless saveAnyway, which is recorded on the version.
   */
  async saveChecks(
    cardId: string,
    draft: unknown,
    opts: { saveAnyway?: boolean; author?: 'user' | 'appeal_agent'; fixType?: CheckSetRow['fix_type']; extraBank?: { answer: string; expected_verdict: 'correct' | 'wrong'; question?: string }[] } = {}
  ): Promise<SaveChecksResult> {
    const v = validateCheckSet(draft)
    if (!v.ok) return { status: 'invalid', errors: v.errors }
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    const active = this.repo.activeCheckSet(cardId)
    const bank = [
      ...this.repo.listBank(cardId),
      // An extra entry may name the question it was answered to (see MarkingService.regression).
      ...(opts.extraBank ?? []).map((b, i) => ({ id: `new${i}`, answer: b.answer, expected_verdict: b.expected_verdict, source: 'appeal' as const, ...(b.question === undefined ? {} : { question: b.question }) }))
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
