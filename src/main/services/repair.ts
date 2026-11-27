import { z } from 'zod'
import { validateCheckSet } from '@shared/checkSet'
import { parseCloze } from '@shared/cloze'
import {
  FIX_UNFINISHED_REASON,
  REPAIR_ACTIONS,
  type Card,
  type ChatMessage,
  type QuestionReworkContext,
  type QuestionReworkTurn,
  type RegressionResult,
  type RepairOption,
  type RepairSession
} from '@shared/types'
import type { Repo } from '../db/repo'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { optionsFeedback, QUESTION_REWORK_KICKOFF, questionReworkContext, REPAIR_KICKOFF, repairContext, type RepairNote } from '../prompts/repair'
import { withImages } from '../prompts/modelText'
import type { CardService } from './cards'
import type { GenerationQueue } from './generation'
import type { MarkingService } from './marking'

export const MAX_OPTION_RETRIES = 2
/** A fix still marked as fixing this long after it was applied expires (the card needs attention again). */
export const FIX_TIMEOUT_MS = 5 * 60_000

const OptionSchema = z.object({
  label: z.string().min(1).max(80),
  explanation: z.string().min(1),
  action: z.enum(REPAIR_ACTIONS),
  new_answer: z.string().min(1).optional(),
  new_question: z.string().min(1).optional(),
  new_passage: z.string().min(1).optional(),
  check_set: z.unknown().optional()
})

/** Why a passage can't replace a cloze note's passage, or null when it can: it must parse, with at least one gap. */
export function passageError(passage: string): string | null {
  const p = parseCloze(passage)
  return p.ok ? null : `new_passage is not a valid cloze passage: ${p.errors.join('; ')}`
}

/**
 * Parses the ```options block. Invalid options are dropped and reported. For a cloze card (`cloze`), correct_answer
 * and rewrite_question need a valid `new_passage`; their new_question and new_answer are dropped.
 * Other cards' options never carry a new_passage.
 */
export function parseOptions(text: string, hasCheckSet: boolean, cloze = false): { options: RepairOption[] | null; errors: string[] } {
  if (!text.includes('```options')) return { options: null, errors: [] }
  let raw: any
  try {
    raw = extractJsonObject(text)
  } catch {
    return { options: null, errors: ['options block is not valid JSON'] }
  }
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(raw?.options) ? raw.options : []
  const options: RepairOption[] = []
  const errors: string[] = []
  list.slice(0, 4).forEach((o, i) => {
    const p = OptionSchema.safeParse(o)
    if (!p.success) return errors.push(`option ${i + 1}: ${p.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`)
    const opt = p.data as RepairOption & { check_set?: unknown }
    const textFix = opt.action === 'correct_answer' || opt.action === 'rewrite_question'
    if (cloze && textFix) {
      if (!opt.new_passage) return errors.push(`option ${i + 1}: on a cloze card ${opt.action} needs new_passage (the note's whole new passage)`)
      const bad = passageError(opt.new_passage)
      if (bad) return errors.push(`option ${i + 1}: ${bad}`)
      delete opt.new_question
      delete opt.new_answer
    } else {
      if (opt.action === 'correct_answer' && !opt.new_answer) return errors.push(`option ${i + 1}: correct_answer needs new_answer`)
      if (opt.action === 'rewrite_question' && !opt.new_question) return errors.push(`option ${i + 1}: rewrite_question needs new_question`)
      delete opt.new_passage
    }
    if ((opt.action === 'edit_checks' || opt.action === 'keep_answer') && !hasCheckSet) {
      return errors.push(`option ${i + 1}: ${opt.action} needs an existing check set; this card has none`)
    }
    if (opt.action === 'edit_checks') {
      const v = validateCheckSet(opt.check_set, { generated: true })
      if (!v.ok) return errors.push(`option ${i + 1} check_set: ${v.errors.join('; ')}`)
      opt.check_set = v.value
    } else {
      delete opt.check_set
    }
    options.push(opt)
  })
  if (!list.length) errors.push('options block has no options')
  return { options: options.length ? options : null, errors }
}

/**
 * Parses a question rework reply: only `rewrite_question` options are kept, without `new_answer`
 * (the draft's answer and options are the learner's). Other actions are reported as errors.
 */
export function parseRewriteOptions(text: string): { options: RepairOption[] | null; errors: string[] } {
  const parsed = parseOptions(text, false)
  const errors = [...parsed.errors]
  const options: RepairOption[] = []
  for (const o of parsed.options ?? []) {
    if (o.action !== 'rewrite_question') {
      errors.push(`"${o.label}": only rewrite_question options can be offered here, not ${o.action}`)
      continue
    }
    options.push({ label: o.label, explanation: o.explanation, action: o.action, new_question: o.new_question })
  }
  return { options: options.length ? options : null, errors }
}

/**
 * One turn of the question rework chat for an unsaved multiple-choice draft whose question the
 * generator declined. `transcript` is the conversation so far, held by the renderer, ending with the
 * user's new message; an empty one starts the chat with a hidden kickoff. Nothing is stored.
 */
export async function reworkQuestionTurn(llm: LlmClient, context: QuestionReworkContext, transcript: ChatMessage[]): Promise<QuestionReworkTurn> {
  const messages: ChatMessage[] = transcript.length ? [...transcript] : [{ role: 'user', content: QUESTION_REWORK_KICKOFF }]
  if (messages[messages.length - 1].role !== 'user') throw new Error('Write a message to send')
  const system = questionReworkContext(context)
  let options: RepairOption[] | null = null
  for (let attempt = 0; attempt <= MAX_OPTION_RETRIES; attempt++) {
    const reply = await llm.chat(messages, { system })
    messages.push({ role: 'assistant', content: reply })
    const parsed = parseRewriteOptions(reply)
    options = parsed.options
    if (!parsed.errors.length || attempt === MAX_OPTION_RETRIES) break
    messages.push({ role: 'user', content: optionsFeedback(parsed.errors) })
  }
  // The chat saw images as descriptions: a reworded question gets the draft's image references back.
  return { transcript: messages, options: options?.map((o) => withImages(o, { question: [context.question] })) ?? null }
}

export type ApplyResult =
  | { status: 'applied'; session: RepairSession; card: Card }
  | { status: 'blocked'; regression: RegressionResult }

export class RepairService {
  constructor(
    private repo: Repo,
    private llm: () => LlmClient,
    private cards: CardService,
    private queue: GenerationQueue,
    private marking: MarkingService,
    /** Tells the renderer a card changed (the fixing marker set or expired). */
    private onChange: (cardId: string | null) => void = () => {}
  ) {}

  private expiryTimer: ReturnType<typeof setTimeout> | null = null

  /**
   * Why a passage fix would delete cards of the note (a one-click fix never does; that is a note edit), or null.
   * Asks `previewCloze`, so it follows however the note derives its cards.
   */
  private removesCards(noteId: string, passage: string): string | null {
    const removed = this.cards.previewCloze(passage, noteId).removed
    return removed.length ? 'new_passage must keep every gap the passage has: removing one would delete cards; leave that to a note edit' : null
  }

  /** Drops cloze passage options that would delete cards, reporting them so the assistant corrects them. */
  private dropDestructivePassages(noteId: string, parsed: { options: RepairOption[] | null; errors: string[] }): void {
    if (!parsed.options) return
    const kept = parsed.options.filter((o) => {
      const bad = o.new_passage ? this.removesCards(noteId, o.new_passage) : null
      if (bad) parsed.errors.push(`"${o.label}": ${bad}`)
      return !bad
    })
    parsed.options = kept.length ? kept : null
  }

  /** The card's note with its ordinal, or null for a standalone card (or a note that no longer exists). */
  private noteOf(card: Card): RepairNote | null {
    if (!card.note) return null
    const note = this.repo.getNote(card.note.id)
    return note ? { kind: note.kind, ord: card.note.ord, fields: note.fields } : null
  }

  /** Returns the card's open session, or starts one with the assistant's diagnosis. */
  async open(cardId: string): Promise<RepairSession> {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    const existing = this.repo.openRepairSession(cardId)
    if (existing && existing.check_set_id === (card.active_check_set_id ?? null) && existing.transcript.length) return existing
    const s = this.repo.createRepairSession(cardId, card.active_check_set_id)
    return this.turn(s, REPAIR_KICKOFF)
  }

  async send(sessionId: string, text: string): Promise<RepairSession> {
    const s = this.repo.getRepairSession(sessionId)
    if (!s || s.closed_at) throw new Error('repair session is not open')
    return this.turn(s, text)
  }

  private async turn(s: RepairSession, text: string): Promise<RepairSession> {
    const card = this.repo.getCard(s.card_id)!
    const checkSet = this.repo.activeCheckSet(card.id)
    const note = this.noteOf(card)
    const system = repairContext({
      card,
      checkSet,
      ownBank: this.repo.listBank(card.id).filter((b) => b.source !== 'seeded'),
      note
    })
    const transcript = [...s.transcript, { role: 'user' as const, content: text }]
    let options: RepairOption[] | null = null
    for (let attempt = 0; attempt <= MAX_OPTION_RETRIES; attempt++) {
      const reply = await this.llm().chat(transcript, { system })
      transcript.push({ role: 'assistant', content: reply })
      const parsed = parseOptions(reply, !!checkSet, note?.kind === 'cloze')
      // The assistant saw images as descriptions: each new question, answer or passage gets its own image references back.
      parsed.options = parsed.options?.map((o) => withImages(o, { question: [card.question], answer: [card.answer], passage: [note?.kind === 'cloze' ? note.fields.text : null] })) ?? null
      if (note?.kind === 'cloze') this.dropDestructivePassages(card.note!.id, parsed)
      options = parsed.options
      if (!parsed.errors.length || attempt === MAX_OPTION_RETRIES) break
      transcript.push({ role: 'user', content: optionsFeedback(parsed.errors) })
    }
    this.repo.saveRepairSession(s.id, transcript, options)
    return this.repo.getRepairSession(s.id)!
  }

  async apply(sessionId: string, index: number, opts: { applyAnyway?: boolean } = {}): Promise<ApplyResult> {
    const s = this.repo.getRepairSession(sessionId)
    if (!s || s.closed_at) throw new Error('repair session is not open')
    const option = s.options?.[index]
    if (!option) throw new Error('no such option')
    const card = this.repo.getCard(s.card_id)!
    const active = this.repo.activeCheckSet(card.id)

    // The fixing marker is set with the change, so the card never shows as needing attention in between.
    // The expiry timer is armed as soon as it commits, so it also runs while a retest is awaited.
    const fixing = <T>(kind: 'fixing' | 'regenerating', fn: () => T): T => {
      const result = this.repo.tx(() => {
        this.repo.setFixing(card.id, kind)
        return fn()
      })
      this.armExpiry()
      return result
    }
    // A cloze card's question and answer come from its note's passage: its text fixes replace the passage.
    if (option.new_passage && (option.action === 'correct_answer' || option.action === 'rewrite_question')) {
      const note = this.noteOf(card)
      if (note?.kind !== 'cloze') throw new Error('This option changes a cloze passage, but the card is not a cloze card')
      const bad = passageError(option.new_passage) ?? this.removesCards(card.note!.id, option.new_passage)
      if (bad) throw new Error(bad)
      fixing('fixing', () => {
        const r = this.cards.editCloze(card.note!.id, option.new_passage!, note.fields.extra ?? '', true)
        // A passage that keeps this card's own text leaves its checks; the flagged card is judged again anyway.
        if (r.unchanged.includes(note.ord)) this.cards.regenerate(card.id)
      })
      this.repo.closeRepairSession(sessionId, option.action)
      this.armExpiry()
      return { status: 'applied', session: this.repo.getRepairSession(sessionId)!, card: this.repo.getCard(card.id)! }
    }
    switch (option.action) {
      case 'correct_answer':
        fixing('fixing', () => this.cards.editText(card.id, card.question, option.new_answer!, true))
        break
      case 'rewrite_question':
        fixing('fixing', () => this.cards.editText(card.id, option.new_question!, option.new_answer ?? card.answer, true))
        break
      case 'regenerate':
        fixing('regenerating', () => this.cards.regenerate(card.id))
        break
      case 'manual_marking':
        await this.cards.setManual(card.id, true)
        break
      case 'keep_answer': {
        if (!active) throw new Error('card has no check set')
        const row = fixing('fixing', () =>
          this.cards.activate(card.id, { ...active.json, accuracy_warnings: [] }, active.id, {
            author: 'user',
            fixType: 'repair:keep_answer',
            savedAnyway: false
          })
        )
        await this.retest(card.id, row.id)
        break
      }
      case 'edit_checks': {
        const cs = option.check_set!
        const own = this.repo.listBank(card.id).filter((b) => b.source !== 'seeded')
        const gate = own.length ? await this.marking.regression(card.question, cs, own, active?.json) : { passed: true, entries: [] }
        if (!gate.passed && !opts.applyAnyway) return { status: 'blocked', regression: gate }
        const row = fixing('fixing', () => {
          const r = this.cards.activate(card.id, cs, active?.id ?? null, {
            author: 'user',
            fixType: 'repair:edit_checks',
            savedAnyway: !gate.passed
          })
          this.repo.replaceSeededBank(card.id, cs.test_answers.map((t) => ({ answer: t.answer, expected: t.expected })))
          return r
        })
        await this.retest(card.id, row.id)
        break
      }
    }
    this.repo.closeRepairSession(sessionId, option.action)
    this.armExpiry()
    return { status: 'applied', session: this.repo.getRepairSession(sessionId)!, card: this.repo.getCard(card.id)! }
  }

  /**
   * Reruns the markability test for a fixing card (assess clears the marker); a test that can't run ends the fix.
   * Once the fix expired or was re-applied (its fixing_since changed), the test's result or error leaves the card alone.
   */
  private async retest(cardId: string, checkSetId: string): Promise<void> {
    const since = this.repo.getCard(cardId)?.fixing_since ?? null
    const isCurrent = () => since !== null && this.repo.getCard(cardId)?.fixing_since === since
    this.onChange(cardId)
    try {
      await this.queue.assess(cardId, checkSetId, isCurrent)
    } catch (e) {
      if (isCurrent()) {
        this.repo.setCardStatus(cardId, 'needs_attention', `${FIX_UNFINISHED_REASON}: ${(e as Error).message}`)
        this.onChange(cardId)
      }
      throw e
    }
  }

  /** At startup: expires fixes older than FIX_TIMEOUT_MS (e.g. the app closed mid-fix) and watches the rest. */
  startFixWatch(): void {
    this.expireFixes()
  }

  stopFixWatch(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer)
    this.expiryTimer = null
  }

  /** Expires every overdue fix, notifies the renderer, then waits for the next one to fall due. */
  expireFixes(): void {
    const expired = this.repo.expireFixing(new Date(Date.now() - FIX_TIMEOUT_MS).toISOString())
    for (const id of expired) this.onChange(id)
    this.armExpiry()
  }

  /** One timer, for the oldest fix still marked; finished fixes are simply not found when it fires. */
  private armExpiry(): void {
    this.stopFixWatch()
    const oldest = this.repo.listFixing()[0]
    if (!oldest) return
    const delay = Math.max(0, Date.parse(oldest.fixing_since) + FIX_TIMEOUT_MS - Date.now())
    this.expiryTimer = setTimeout(() => this.expireFixes(), delay)
    this.expiryTimer.unref?.()
  }

}
