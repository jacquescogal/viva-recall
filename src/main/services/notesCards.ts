import { z } from 'zod'
import { MCQ_AUTHORING_MAX_OPTIONS, MCQ_MIN_OPTIONS, MCQ_OPTION_MAX_CHARS } from '@shared/mcq'
import { NOTES_MAX_CHARS, NOTES_MAX_DRAFTS, notesTooLongMessage } from '@shared/notes'
import type { ChatMessage, NoteDraft, NotesGenerated, NotesGenerateRequest } from '@shared/types'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { NOTES_CARDS_SYSTEM, notesCardsRepairMessage, notesCardsUserMessage } from '../prompts/notesCards'
import { GenerationError } from './generation'

/** A refused request, a failed call or a reply that stayed invalid after the retry. The message is for the user. */
export class NotesGenerationError extends GenerationError {}

/** Longest question or free-text answer accepted from the generator. */
const TEXT_MAX_CHARS = 4000

const text = z.string()
const ReplySchema = z.object({
  cards: z.array(
    z.discriminatedUnion('type', [
      z.object({ type: z.literal('free'), question: text, answer: text }),
      z.object({ type: z.literal('mcq'), question: text, answer: text, wrong: z.array(text) })
    ])
  )
})

const key = (s: string) => s.trim().toLowerCase()
const clampOptions = (n: number) => (Number.isInteger(n) ? Math.max(MCQ_MIN_OPTIONS, Math.min(MCQ_AUTHORING_MAX_OPTIONS, n)) : MCQ_MIN_OPTIONS)

type Checked = { ok: true; value: NotesGenerated } | { ok: false; errors: string[] }

/** Validates one parsed reply. Errors are fed back to the model, so they name the card by its number. */
export function checkNotesReply(parsed: unknown, kind: NotesGenerateRequest['kind'], optionCount: number): Checked {
  const r = ReplySchema.safeParse(parsed)
  if (!r.success) {
    return { ok: false, errors: r.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)) }
  }
  const errors: string[] = []
  const all = r.data.cards
  const cards = all.slice(0, NOTES_MAX_DRAFTS)
  const wrongCount = optionCount - 1
  const drafts: NoteDraft[] = cards.map((c, n) => {
    const at = `card ${n + 1}`
    const question = c.question.trim()
    const answer = c.answer.trim()
    if (!question) errors.push(`${at}: "question" must not be blank`)
    if (question.length > TEXT_MAX_CHARS) errors.push(`${at}: the question must be at most ${TEXT_MAX_CHARS} characters`)
    if (!answer) errors.push(`${at}: "answer" must not be blank`)
    if (c.type === 'free') {
      if (answer.length > TEXT_MAX_CHARS) errors.push(`${at}: the answer must be at most ${TEXT_MAX_CHARS} characters`)
      if (kind === 'mcq') errors.push(`${at}: only multiple-choice cards were asked for`)
      return { kind: 'free', question, answer }
    }
    if (kind === 'free') errors.push(`${at}: only free-text cards were asked for`)
    if (answer.length > MCQ_OPTION_MAX_CHARS) errors.push(`${at}: the answer must be at most ${MCQ_OPTION_MAX_CHARS} characters`)
    const wrong = c.wrong.map((w) => w.trim())
    if (wrong.length !== wrongCount) errors.push(`${at}: "wrong" must have exactly ${wrongCount} option(s), got ${wrong.length}`)
    if (wrong.some((w) => !w)) errors.push(`${at}: wrong options must not be blank`)
    const seen = new Set<string>([key(answer)])
    for (const w of wrong) {
      if (!w) continue
      if (w.length > MCQ_OPTION_MAX_CHARS) errors.push(`${at}: "${w.slice(0, 40)}…" is longer than ${MCQ_OPTION_MAX_CHARS} characters`)
      if (key(w) === key(answer)) errors.push(`${at}: "${w}" is the correct answer, not a wrong option`)
      else if (seen.has(key(w))) errors.push(`${at}: "${w}" is listed more than once`)
      seen.add(key(w))
    }
    return { kind: 'mcq', question, answer, wrong }
  })
  if (kind === 'mix' && drafts.length >= 2) {
    if (!drafts.some((d) => d.kind === 'free')) errors.push('a mix needs at least one free-text card')
    if (!drafts.some((d) => d.kind === 'mcq')) errors.push('a mix needs at least one multiple-choice card')
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { drafts, capped: all.length > NOTES_MAX_DRAFTS } }
}

/**
 * Drafts cards from pasted notes with the generator agent. One repair retry feeds validation errors back,
 * as check generation does. `optionCount` is the configured options per multiple-choice card. Saves nothing.
 */
export async function generateCardsFromNotes(llm: LlmClient, request: NotesGenerateRequest, optionCount: number): Promise<NotesGenerated> {
  const notes = request.notes.trim()
  if (!notes) throw new NotesGenerationError('Paste some notes first')
  if (notes.length > NOTES_MAX_CHARS) throw new NotesGenerationError(notesTooLongMessage(notes.length))
  const count = clampOptions(optionCount)

  const messages: ChatMessage[] = [
    { role: 'user', content: notesCardsUserMessage({ notes, kind: request.kind, optionCount: count, maxCards: NOTES_MAX_DRAFTS }) }
  ]
  let lastErrors: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw: string
    try {
      raw = await llm.chat(messages, { system: NOTES_CARDS_SYSTEM, json: true })
    } catch (e) {
      throw new NotesGenerationError(`Couldn’t reach the generator: ${(e as Error).message}`)
    }
    let parsed: unknown
    try {
      parsed = extractJsonObject(raw)
    } catch {
      parsed = undefined
    }
    const c = parsed === undefined ? { ok: false as const, errors: ['output was not a JSON object'] } : checkNotesReply(parsed, request.kind, count)
    if (c.ok) {
      if (!c.value.drafts.length) throw new NotesGenerationError('No cards could be made from these notes.')
      return c.value
    }
    lastErrors = c.errors
    messages.push({ role: 'assistant', content: raw }, { role: 'user', content: notesCardsRepairMessage(c.errors) })
  }
  throw new NotesGenerationError(`Couldn’t make draft cards (the generator’s reply was invalid twice): ${lastErrors.join('; ')}`)
}
