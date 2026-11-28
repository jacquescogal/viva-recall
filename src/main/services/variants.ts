import { mediaRefs } from '@shared/richText'
import { MAX_CARD_VARIANTS, type Card, type CardVariant, type ChatMessage, type VariantRecheckResult } from '@shared/types'
import type { Repo } from '../db/repo'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { modelText, restoreImages } from '../prompts/modelText'
import {
  VARIANT_RECHECK_SYSTEM,
  variantRecheckUserMessage,
  VARIANTS_PROMPT_VERSION,
  VARIANTS_SYSTEM,
  variantsRepairMessage,
  variantsUserMessage
} from '../prompts/variants'

export const VARIANTS_FREE_ONLY = 'Only free-text cards can have reworded questions.'
export const VARIANTS_FULL = 'This card already has two reworded questions. Delete one to make another.'
export const VARIANT_NOT_STALE = 'This reworded question is already up to date.'
export const VARIANT_MISSING = 'This reworded question no longer exists.'
/** A variant written or rechecked while its card's text changed is stale with this reason. */
export const VARIANT_CHANGED_REASON = 'The card changed while this was being checked'
export const VARIANT_MISMATCH_REASON = 'It no longer asks for the same answer.'
export const VARIANT_RECHECK_UNREADABLE = "The generator's recheck reply couldn't be read, so this reworded question is still stale. Try again."
/** Prefix of a card's variant_error when writing-time reworded questions were not made. */
export const VARIANT_ERROR_PREFIX = "Reworded questions weren't made"

export class VariantError extends Error {}

export const VARIANTS_BUSY = 'Already making reworded questions for this card.'
/** A request refused because the card's reworded questions are already being made (no model call was made). */
export class VariantBusyError extends Error {
  constructor() {
    super(VARIANTS_BUSY)
  }
}

/** A one-word answer this short is not looked for in reworded questions (see validateVariantText). */
export const SHORT_ANSWER_MAX = 2

/** Shortest reworded question, in characters. */
export const VARIANT_MIN_CHARS = 3

/** Longest reworded question for `question`: the larger of 200 and twice its length, never more than 2,000. */
export function variantMaxChars(question: string): number {
  return Math.min(2000, Math.max(200, 2 * question.trim().length))
}

/** The lowercase words (letters and digits) of the model-text view of `text`. */
const words = (text: string): string[] => modelText(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Words that change no meaning on their own: adding or removing one is not a rewording. */
export const FILLER_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'so', 'then', 'just', 'really', 'actually', 'exactly', 'please', 'now', 'also', 'again', 'here',
  'there', 'well', 'quite', 'very', 'basically', 'simply', 'precisely', 'briefly'
])

/**
 * Whether two texts are the same wording: the same words (so letter case, spacing, punctuation and hyphenation are
 * ignored), or the same apart from one added or removed filler word.
 */
export function sameWording(a: string, b: string): boolean {
  const x = words(a)
  const y = words(b)
  if (x.join(' ') === y.join(' ')) return true
  if (Math.abs(x.length - y.length) !== 1) return false
  const [long, short] = x.length > y.length ? [x, y] : [y, x]
  const i = short.findIndex((w, k) => w !== long[k])
  const at = i < 0 ? short.length : i
  return FILLER_WORDS.has(long[at]) && long.slice(at + 1).join(' ') === short.slice(at).join(' ')
}

/** Whether `needle`'s words appear in `hay`'s words, in order and next to each other. */
function containsWords(hay: string[], needle: string[]): boolean {
  if (!needle.length || needle.length > hay.length) return false
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer
    return true
  }
  return false
}

export interface VariantContext {
  question: string
  answer: string
  /** The card's other reworded questions it must differ from. */
  others: readonly string[]
}

/** The rules one reworded question breaks, as phrases ("contains the answer"); empty when it is valid. */
export function validateVariantText(text: string, ctx: VariantContext): string[] {
  const t = text.trim()
  const errors: string[] = []
  const max = variantMaxChars(ctx.question)
  if (t.length < VARIANT_MIN_CHARS) errors.push(`is too short (under ${VARIANT_MIN_CHARS} characters)`)
  if (t.length > max) errors.push(`is longer than ${max} characters`)
  if (sameWording(t, ctx.question)) errors.push('is the same as the original question')
  if (ctx.others.some((o) => sameWording(o, t))) errors.push('is the same as another reworded question')
  // A one-word answer of SHORT_ANSWER_MAX characters or fewer ("No", "A", "4") would match ordinary words, so it is
  // left to the prompt rather than refusing replies that cost a call each.
  const answer = words(ctx.answer)
  const tooShort = answer.length === 1 && answer[0].length <= SHORT_ANSWER_MAX
  if (!tooShort && !containsWords(words(ctx.question), answer) && containsWords(words(t), answer)) errors.push('contains the answer')
  const own = new Set(mediaRefs(ctx.question))
  if (mediaRefs(t).some((h) => !own.has(h))) errors.push("uses an image the question doesn't have")
  return errors
}

export type VariantsValidation = { ok: true; value: string[] } | { ok: false; errors: string[] }

/**
 * A generator reply checked against the card: `{ "variants": [...] }` with exactly `count` strings, each valid
 * (see validateVariantText) and different from the others in the reply. Image descriptions are restored from the
 * question first.
 */
export function validateVariants(raw: unknown, ctx: VariantContext & { count: number }): VariantsValidation {
  const list = (raw as { variants?: unknown } | null)?.variants
  if (!Array.isArray(list)) return { ok: false, errors: ['output must be an object with a "variants" list'] }
  const errors: string[] = []
  if (list.length !== ctx.count) errors.push(`"variants" must have exactly ${ctx.count}, got ${list.length}`)
  const accepted: string[] = []
  list.slice(0, ctx.count).forEach((v, i) => {
    if (typeof v !== 'string') return errors.push(`reworded question ${i + 1} is not a string`)
    const text = restoreImages(v.trim(), [ctx.question])
    const own = validateVariantText(text, { ...ctx, others: [...ctx.others, ...accepted] })
    if (own.length) errors.push(...own.map((e) => `reworded question ${i + 1} ${e}`))
    else accepted.push(text)
  })
  return errors.length ? { ok: false, errors } : { ok: true, value: accepted }
}

/** One generator call for `count` reworded questions, with one repair retry that feeds the errors back. */
export async function writeVariants(llm: LlmClient, ctx: VariantContext & { count: number }): Promise<string[]> {
  const messages: ChatMessage[] = [{ role: 'user', content: variantsUserMessage(ctx.question, ctx.answer, ctx.count, ctx.others) }]
  let lastErrors: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await llm.chat(messages, { system: VARIANTS_SYSTEM, json: true })
    let parsed: unknown
    try {
      parsed = extractJsonObject(raw)
    } catch {
      parsed = null
    }
    const v = parsed === null ? { ok: false as const, errors: ['output was not a JSON object'] } : validateVariants(parsed, ctx)
    if (v.ok) return v.value
    lastErrors = v.errors
    messages.push({ role: 'assistant', content: raw }, { role: 'user', content: variantsRepairMessage(v.errors) })
  }
  throw new VariantError(`The generator's reworded questions were invalid twice: ${lastErrors.join('; ')}`)
}

/** The recheck reply's object, or null when it is not one. */
function readRecheck(raw: string): { same_answer?: unknown; reason?: unknown } | null {
  try {
    const v = extractJsonObject(raw)
    return v && typeof v === 'object' ? (v as { same_answer?: unknown; reason?: unknown }) : null
  } catch {
    return null
  }
}

/** Reworded questions of free-text cards (question-variants spec), written with the generator agent. */
export class VariantService {
  constructor(
    private repo: Repo,
    private llm: () => LlmClient,
    private onChange: (cardId: string | null) => void = () => {}
  ) {}

  /** Cards whose reworded questions are being written or rechecked right now (one generator call each). */
  private inFlight = new Set<string>()
  /** Self-marked cards whose reworded-question call waits for a free generation slot. */
  private waiting = new Set<string>()

  list(cardId: string): CardVariant[] {
    return this.repo.listVariants(cardId)
  }

  /**
   * Whether the card's reworded questions are being made: a generator call is running for it, or its generation job
   * will write them once its checks are ready.
   */
  inProgress(cardId: string): boolean {
    return this.inFlight.has(cardId) || this.waiting.has(cardId) || this.repo.hasPendingVariantJob(cardId)
  }

  /** Marks a card whose writing-time call waits for a slot (see GenerationQueue.writeVariantsOnly); afterChecks clears it. */
  wait(cardId: string): void {
    this.waiting.add(cardId)
    this.onChange(cardId)
  }

  private requireFree(cardId: string): Card {
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('This card no longer exists')
    if (card.kind !== 'free') throw new Error(VARIANTS_FREE_ONLY)
    return card
  }

  /**
   * Writes up to `n` reworded questions with one generator call (plus one repair retry), filling the card's free
   * slots (MAX_CARD_VARIANTS minus its fresh ones). Refused, without a call, for a multiple-choice card, one with no
   * free slot, or one whose reworded questions are already being made (see inProgress). The oldest stale ones are
   * deleted to stay within MAX_CARD_VARIANTS. Switches the card's "Use reworded questions" on and clears its
   * variant_error. Returns the card's variants.
   */
  async generate(cardId: string, n: number = MAX_CARD_VARIANTS): Promise<CardVariant[]> {
    const card = this.requireFree(cardId)
    // Checked before anything is paid for: a double click, or a click while the writing-time job makes them.
    if (this.inProgress(cardId)) throw new VariantBusyError()
    const fresh = this.repo.listVariants(cardId).filter((v) => !v.stale)
    const slots = MAX_CARD_VARIANTS - fresh.length
    if (slots <= 0) throw new Error(VARIANTS_FULL)
    const count = Math.min(Math.max(1, Math.floor(n)), slots)
    this.inFlight.add(cardId)
    let texts: string[]
    try {
      this.onChange(cardId)
      texts = await writeVariants(this.llm(), { question: card.question, answer: card.answer, others: fresh.map((v) => v.text), count })
    } catch (e) {
      this.inFlight.delete(cardId)
      this.onChange(cardId)
      throw e
    }
    this.inFlight.delete(cardId)
    this.repo.tx(() => {
      const now = this.repo.getCard(cardId)
      if (!now) throw new Error('This card no longer exists')
      const changed = now.question !== card.question || now.answer !== card.answer
      const current = this.repo.listVariants(cardId)
      // Another request may have filled a slot meanwhile.
      const room = MAX_CARD_VARIANTS - current.filter((v) => !v.stale).length
      if (room <= 0) throw new Error(VARIANTS_FULL)
      const adding = texts.slice(0, room)
      let total = current.length
      for (const v of current.filter((v) => v.stale)) {
        if (total + adding.length <= MAX_CARD_VARIANTS) break
        this.repo.deleteVariant(v.id)
        total--
      }
      for (const text of adding) {
        this.repo.insertVariant({
          card_id: cardId,
          text,
          prompt_version: VARIANTS_PROMPT_VERSION,
          source_question: card.question,
          source_answer: card.answer,
          stale_reason: changed ? VARIANT_CHANGED_REASON : null
        })
      }
      this.repo.setUseVariants(cardId, true)
      this.repo.setVariantError(cardId, null)
    })
    this.onChange(cardId)
    return this.repo.listVariants(cardId)
  }

  /**
   * Writing-time reworded questions, run by the card's generation job once its checks are ready. Never throws: a
   * failure is recorded as the card's variant_error and the card is otherwise untouched.
   */
  async afterChecks(cardId: string): Promise<void> {
    this.waiting.delete(cardId)
    try {
      await this.generate(cardId, MAX_CARD_VARIANTS)
    } catch (e) {
      // Another request is already making them; it reports its own outcome.
      if (e instanceof VariantBusyError) return
      try {
        if (this.repo.getCard(cardId)) this.repo.setVariantError(cardId, `${VARIANT_ERROR_PREFIX}: ${(e as Error).message}`)
        this.onChange(cardId)
      } catch {
        // Nothing more to report: the card must not fail because of its reworded questions.
      }
    }
  }

  /**
   * Rechecks a stale reworded question against the card's current text: the validation rules (no model call when
   * they fail), then one generator call. Fresh again when it still asks for the same answer; otherwise it stays stale
   * with the reason. Refused for one that is not stale.
   */
  async recheck(variantId: string): Promise<VariantRecheckResult> {
    const v = this.repo.getVariant(variantId)
    if (!v) throw new Error(VARIANT_MISSING)
    if (!v.stale) throw new Error(VARIANT_NOT_STALE)
    const card = this.requireFree(v.card_id)
    const others = this.repo
      .listVariants(card.id)
      .filter((o) => !o.stale && o.id !== v.id)
      .map((o) => o.text)
    // Same guard as generate: a double click pays once, and a generate can't delete this variant mid-call.
    if (this.inProgress(card.id)) throw new VariantBusyError()
    const errors = validateVariantText(v.text, { question: card.question, answer: card.answer, others })
    if (errors.length) return this.keepStale(v.id, `This reworded question ${errors.join(' and ')}.`)

    this.inFlight.add(card.id)
    let raw: string
    try {
      this.onChange(card.id)
      raw = await this.llm().chat([{ role: 'user', content: variantRecheckUserMessage(card.question, card.answer, v.text) }], {
        system: VARIANT_RECHECK_SYSTEM,
        json: true
      })
    } catch (e) {
      this.inFlight.delete(card.id)
      this.onChange(card.id)
      throw e
    }
    this.inFlight.delete(card.id)
    const verdict = readRecheck(raw)
    if (!verdict || typeof verdict.same_answer !== 'boolean') this.onChange(card.id)
    if (!verdict || typeof verdict.same_answer !== 'boolean') throw new Error(VARIANT_RECHECK_UNREADABLE)

    const now = this.repo.getCard(card.id)
    if (!this.repo.getVariant(v.id)) throw new Error(VARIANT_MISSING)
    if (!now || now.question !== card.question || now.answer !== card.answer) return this.keepStale(v.id, VARIANT_CHANGED_REASON)
    if (!verdict.same_answer) {
      const reason = typeof verdict.reason === 'string' && verdict.reason.trim() ? verdict.reason.trim() : VARIANT_MISMATCH_REASON
      return this.keepStale(v.id, reason)
    }
    this.repo.refreshVariant(v.id, { question: card.question, answer: card.answer, prompt_version: VARIANTS_PROMPT_VERSION })
    this.onChange(card.id)
    return { status: 'fresh', variant: this.repo.getVariant(v.id)! }
  }

  private keepStale(variantId: string, reason: string): VariantRecheckResult {
    this.repo.setVariantStaleReason(variantId, reason)
    const variant = this.repo.getVariant(variantId)!
    this.onChange(variant.card_id)
    return { status: 'stale', variant, reason }
  }

  delete(variantId: string): void {
    const v = this.repo.getVariant(variantId)
    if (!v) throw new Error(VARIANT_MISSING)
    this.repo.deleteVariant(variantId)
    this.onChange(v.card_id)
  }

  /** The card's "Use reworded questions" setting; returns the card. */
  setUseVariants(cardId: string, on: boolean): Card {
    this.requireFree(cardId)
    this.repo.setUseVariants(cardId, on)
    this.onChange(cardId)
    return this.repo.getCard(cardId)!
  }
}
