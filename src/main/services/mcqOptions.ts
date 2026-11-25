import { MCQ_AUTHORING_MAX_OPTIONS, MCQ_OPTION_MAX_CHARS, MCQ_UNCLEAR_CODE, mcqUnclearMessage } from '@shared/mcq'
import type { ChatMessage, McqGeneratedOptions, McqGenerateRequest } from '@shared/types'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { MCQ_OPTIONS_SYSTEM, mcqOptionsRepairMessage, mcqOptionsUserMessage } from '../prompts/mcqOptions'

/** A refused request or a reply that stayed invalid after the retry. The message is for the user. */
export class McqGenerationError extends Error {}

/** The generator declined: the question is too unclear to answer or write alternatives for. */
export class McqUnclearQuestionError extends McqGenerationError {
  /** Sent to the renderer on IpcError.code so it can offer the question rework chat. */
  readonly code = MCQ_UNCLEAR_CODE
  constructor(readonly reason: string) {
    super(mcqUnclearMessage(reason))
  }
}

const key = (s: string) => s.trim().toLowerCase()

interface Prepared {
  question: string
  answer: string | null
  wrong: string[]
  wrongCount: number
}

/** Checks the request before any model call; errors are written for the user. */
function prepare(r: McqGenerateRequest): Prepared {
  const errors: string[] = []
  const question = r.question.trim()
  if (!question) errors.push('Write a question')
  const answer = r.answer?.trim() ? r.answer.trim() : null
  const wrong = r.wrong.map((w) => w.trim())
  if (!Number.isInteger(r.slots) || r.slots < 1) errors.push('There are no empty options to fill')
  const filled = (answer === null ? 0 : 1) + wrong.length
  if (filled + r.slots > MCQ_AUTHORING_MAX_OPTIONS) {
    errors.push(`A multiple-choice question can have at most ${MCQ_AUTHORING_MAX_OPTIONS} options`)
  }
  if (wrong.some((w) => !w)) errors.push('Options can’t be blank')
  const seen = new Set<string>(answer === null ? [] : [key(answer)])
  for (const w of wrong) {
    if (!w) continue
    if (seen.has(key(w))) errors.push(`“${w}” is listed more than once`)
    seen.add(key(w))
  }
  if (errors.length) throw new McqGenerationError(errors.join('; '))
  return { question, answer, wrong, wrongCount: r.slots - (answer === null ? 1 : 0) }
}

type Checked = { ok: true; value: McqGeneratedOptions } | { ok: false; errors: string[] } | { ok: 'unclear'; reason: string }

/** Validates one parsed reply against the request. Errors are fed back to the model. */
function checkReply(parsed: unknown, p: Prepared): Checked {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, errors: ['output was not a JSON object'] }
  const o = parsed as Record<string, unknown>
  if (typeof o.unclear === 'string' && o.unclear.trim()) return { ok: 'unclear', reason: o.unclear.trim() }

  const errors: string[] = []
  let answer = p.answer
  if (answer === null) {
    if (typeof o.answer !== 'string' || !o.answer.trim()) errors.push('"answer" must be a non-blank string')
    else {
      answer = o.answer.trim()
      if (answer.length > MCQ_OPTION_MAX_CHARS) errors.push(`the answer must be at most ${MCQ_OPTION_MAX_CHARS} characters`)
    }
  }
  if (!Array.isArray(o.wrong) || o.wrong.some((w) => typeof w !== 'string')) {
    errors.push('"wrong" must be a list of strings')
    return { ok: false, errors }
  }
  const wrong = (o.wrong as string[]).map((w) => w.trim())
  if (wrong.length !== p.wrongCount) errors.push(`"wrong" must have exactly ${p.wrongCount} option(s), got ${wrong.length}`)
  if (wrong.some((w) => !w)) errors.push('wrong options must not be blank')
  for (const w of wrong) {
    if (w.length > MCQ_OPTION_MAX_CHARS) errors.push(`"${w.slice(0, 40)}…" is longer than ${MCQ_OPTION_MAX_CHARS} characters`)
  }

  const existing = new Map(p.wrong.map((w) => [key(w), w]))
  if (answer !== null && existing.has(key(answer))) errors.push(`the answer "${answer}" is already one of the existing wrong options`)
  const seen = new Set<string>()
  for (const w of wrong) {
    if (!w) continue
    const k = key(w)
    if (answer !== null && k === key(answer)) errors.push(`"${w}" is the correct answer, not a wrong option`)
    else if (existing.has(k)) errors.push(`"${w}" is already one of the existing wrong options`)
    else if (seen.has(k)) errors.push(`"${w}" is listed more than once`)
    seen.add(k)
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { answer: answer!, wrong } }
}

/**
 * Fills a multiple-choice draft's empty slots with the generator agent: the answer (when missing) plus
 * wrong options. One repair retry feeds validation errors back, as check generation does. Saves nothing.
 */
export async function generateMcqOptions(llm: LlmClient, request: McqGenerateRequest): Promise<McqGeneratedOptions> {
  const p = prepare(request)
  const messages: ChatMessage[] = [{ role: 'user', content: mcqOptionsUserMessage(p) }]
  let lastErrors: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await llm.chat(messages, { system: MCQ_OPTIONS_SYSTEM, json: true })
    let parsed: unknown
    try {
      parsed = extractJsonObject(raw)
    } catch {
      parsed = undefined
    }
    const c = checkReply(parsed, p)
    if (c.ok === true) return c.value
    if (c.ok === 'unclear') throw new McqUnclearQuestionError(c.reason)
    lastErrors = c.errors
    messages.push({ role: 'assistant', content: raw }, { role: 'user', content: mcqOptionsRepairMessage(c.errors) })
  }
  throw new McqGenerationError(`Couldn’t suggest valid options (the generator’s reply was invalid twice): ${lastErrors.join('; ')}`)
}
