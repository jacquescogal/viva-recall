import type { McqOptionInput, McqOptions } from './types'

export const MCQ_MIN_OPTIONS = 2
export const MCQ_MAX_OPTIONS = 8
/** Options the editor offers (and option generation fills); CSV import still allows MCQ_MAX_OPTIONS. */
export const MCQ_AUTHORING_MAX_OPTIONS = 4
/** Longest option text accepted over IPC (and from option generation). */
export const MCQ_OPTION_MAX_CHARS = 2000

export type McqValidation =
  | { ok: true; value: { question: string; mcq: McqOptions } }
  | { ok: false; errors: string[] }

/**
 * Checks a multiple-choice question and its options, returning them trimmed.
 * Errors are written for the user, in the order the editor shows the fields.
 */
export function validateMcq(question: string, options: McqOptionInput[]): McqValidation {
  const errors: string[] = []
  const q = question.trim()
  if (!q) errors.push('Write a question')

  const texts = options.map((o) => o.text.trim())
  if (texts.length < MCQ_MIN_OPTIONS) errors.push(`A multiple-choice question needs at least ${MCQ_MIN_OPTIONS} options`)
  if (texts.length > MCQ_MAX_OPTIONS) errors.push(`A multiple-choice question can have at most ${MCQ_MAX_OPTIONS} options`)
  if (texts.some((t) => !t)) errors.push('Options can’t be blank')

  const seen = new Set<string>()
  const repeated: string[] = []
  for (const t of texts) {
    if (!t) continue
    const key = t.toLowerCase()
    if (seen.has(key) && !repeated.some((r) => r.toLowerCase() === key)) repeated.push(t)
    seen.add(key)
  }
  for (const r of repeated) errors.push(`“${r}” is listed more than once`)

  const correct = options.flatMap((o, i) => (o.correct ? [i] : []))
  if (correct.length !== 1) errors.push('Mark exactly one option as correct')

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { question: q, mcq: { options: texts, correct: correct[0] } } }
}

/** Stable error code for an option-generation decline: the question is too unclear (sent on IpcError.code). */
export const MCQ_UNCLEAR_CODE = 'mcq_unclear_question'
const MCQ_UNCLEAR_PREFIX = 'This question is too unclear to suggest options: '

/** The readable message for an unclear-question decline. */
export const mcqUnclearMessage = (reason: string) => MCQ_UNCLEAR_PREFIX + reason

/** The generator's reason when `error` is an unclear-question decline (by its code), otherwise null. */
export function mcqUnclearReason(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null
  const e = error as { code?: unknown; message?: unknown }
  if (e.code !== MCQ_UNCLEAR_CODE) return null
  const message = typeof e.message === 'string' ? e.message : ''
  return message.startsWith(MCQ_UNCLEAR_PREFIX) ? message.slice(MCQ_UNCLEAR_PREFIX.length) : message
}

/** A fresh random order of the options (Fisher–Yates). */
export function shuffleOptions(options: readonly string[], random: () => number = Math.random): string[] {
  const out = [...options]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
