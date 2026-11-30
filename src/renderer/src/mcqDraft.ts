/** Pure state for the multiple-choice option list editor (Write cards and Card detail). */
import { MCQ_AUTHORING_MAX_OPTIONS, MCQ_MIN_OPTIONS, validateMcq } from '@shared/mcq'
import type { McqGeneratedOptions, McqGenerateRequest, McqOptionInput, McqOptions, QuestionReworkContext } from '@shared/types'

export type McqOptionDraft = { id: number; text: string }

/**
 * Rows in display order, each with a stable id. The first row is always the answer (the correct
 * option); the rest are wrong options. Storage order doesn't matter: study shuffles the options.
 */
export type McqDraft = { options: McqOptionDraft[]; nextId: number }

/** Rows (the answer included) a new draft starts with when the setting is unknown. */
export const DEFAULT_ROWS = 2
export const MIN_ROWS = MCQ_MIN_OPTIONS
export const MAX_ROWS = MCQ_AUTHORING_MAX_OPTIONS

const clampRows = (n: number) => (Number.isFinite(n) ? Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(n))) : DEFAULT_ROWS)

/** An empty draft with `rows` rows (answer included), kept within 2–4. */
export function newDraft(rows: number = DEFAULT_ROWS): McqDraft {
  const n = clampRows(rows)
  return { options: Array.from({ length: n }, (_, id) => ({ id, text: '' })), nextId: n }
}

/** A draft holding a saved card's options, its correct option moved to the top row. */
export function draftFromMcq(mcq: McqOptions): McqDraft {
  const hasCorrect = mcq.correct >= 0 && mcq.correct < mcq.options.length
  const texts = hasCorrect ? [mcq.options[mcq.correct], ...mcq.options.filter((_, i) => i !== mcq.correct)] : ['', ...mcq.options]
  return { options: texts.map((text, id) => ({ id, text })), nextId: texts.length }
}

export const answerOf = (d: McqDraft) => d.options[0]?.text ?? ''
export const canAdd = (d: McqDraft) => d.options.length < MAX_ROWS
/** Only wrong-option rows (index ≥ 1) can be removed, and only while more than 2 rows exist. */
export const canRemove = (d: McqDraft, index = 1) => index >= 1 && index < d.options.length && d.options.length > MIN_ROWS

export function addOption(d: McqDraft): McqDraft {
  if (!canAdd(d)) return d
  return { ...d, options: [...d.options, { id: d.nextId, text: '' }], nextId: d.nextId + 1 }
}

export function removeOption(d: McqDraft, index: number): McqDraft {
  if (!canRemove(d, index)) return d
  return { ...d, options: d.options.filter((_, i) => i !== index) }
}

export function setOptionText(d: McqDraft, index: number, text: string): McqDraft {
  if (!d.options[index]) return d
  return { ...d, options: d.options.map((o, i) => (i === index ? { ...o, text } : o)) }
}

/** The options as sent over IPC: blank rows dropped, the answer row first and marked correct. */
export function toInputs(d: McqDraft): McqOptionInput[] {
  return d.options.flatMap((o, i) => (o.text.trim() ? [{ text: o.text, correct: i === 0 }] : []))
}

const NO_CORRECT = 'Mark exactly one option as correct'
export const WRITE_QUESTION = 'Write a question'
export const WRITE_ANSWER = 'Write the answer'
export const ADD_WRONG_OPTION = 'Add at least one wrong option'

/** A backend rule, said as what to do in the editor (its rows: the answer on top, then the wrong options). */
function editorHint(e: string, answered: boolean): string {
  if (e === NO_CORRECT) return answered ? e : WRITE_ANSWER
  if (/needs at least \d+ options$/.test(e)) return ADD_WRONG_OPTION
  const many = /can have at most (\d+) options$/.exec(e)
  if (many) return `Remove options to leave at most ${many[1]}`
  const repeated = /^(“.*”) is listed more than once$/.exec(e)
  if (repeated) return `Change the repeated option ${repeated[1]}`
  return e
}

/**
 * What to do before the draft can be submitted (empty when it can be), in the editor's order: the question, the
 * answer, then the options. It checks the same rules as the backend, said as instructions.
 */
export function draftErrors(question: string, d: McqDraft): string[] {
  const v = validateMcq(question, toInputs(d))
  if (v.ok) return []
  const answered = !!answerOf(d).trim()
  const wrong = d.options.slice(1).filter((o) => o.text.trim()).length
  const hints = v.errors
    .map((e) => editorHint(e, answered))
    // With wrong options written, writing the answer is what makes up the count.
    .filter((h) => !(h === ADD_WRONG_OPTION && !answered && wrong > 0))
  const rank = (h: string) => (h === WRITE_QUESTION ? 0 : h === WRITE_ANSWER ? 1 : 2)
  return [...new Set(hints)].sort((a, b) => rank(a) - rank(b))
}

/** What to do before a free-text card can be submitted, in the form's order (empty when it can be). */
export function freeTextHints(question: string, answer: string): string[] {
  return [...(question.trim() ? [] : [WRITE_QUESTION]), ...(answer.trim() ? [] : [WRITE_ANSWER])]
}

/** True when the draft would save something different from the card's current question and options. */
export function draftChanged(question: string, d: McqDraft, savedQuestion: string, saved: McqOptions | null): boolean {
  if (!saved) return true
  if (question.trim() !== savedQuestion.trim()) return true
  const ours = toInputs(d).map((o) => (o.correct ? '\u0000' : '') + o.text.trim())
  const theirs = draftFromMcq(saved).options.map((o, i) => (i === 0 ? '\u0000' : '') + o.text.trim())
  return ours.length !== theirs.length || ours.some((t, i) => t !== theirs[i])
}

const emptyRows = (d: McqDraft) => d.options.filter((o) => !o.text.trim()).length

/**
 * The mcq:generateOptions request that fills the draft's empty rows (the answer row too when it is
 * empty), or null when there is nothing to ask: a blank question, no empty row, or more than 4 rows.
 */
export function generateRequest(question: string, d: McqDraft): McqGenerateRequest | null {
  const slots = emptyRows(d)
  if (!question.trim() || slots === 0 || d.options.length > MAX_ROWS) return null
  const answer = answerOf(d).trim()
  return {
    question: question.trim(),
    answer: answer || null,
    wrong: d.options.slice(1).flatMap((o) => (o.text.trim() ? [o.text.trim()] : [])),
    slots
  }
}

/** Fills only the empty rows: the answer row (if empty) with the answer, then empty wrong rows in order. */
export function applyGenerated(d: McqDraft, g: McqGeneratedOptions): McqDraft {
  const wrong = [...g.wrong]
  return {
    ...d,
    options: d.options.map((o, i) => {
      if (o.text.trim()) return o
      if (i === 0) return { ...o, text: g.answer }
      const next = wrong.shift()
      return next === undefined ? o : { ...o, text: next }
    })
  }
}

export type EnterAction = { focus: number } | 'add' | 'submit' | 'none'

/**
 * What plain Enter in row `index` does: a filled row moves on to the next one (adding a row after
 * the last while there is room); an empty one, or a full list, submits when the card is valid.
 */
export function enterInOption(d: McqDraft, index: number, valid: boolean): EnterAction {
  const o = d.options[index]
  if (!o) return 'none'
  if (o.text.trim()) {
    if (index < d.options.length - 1) return { focus: index + 1 }
    if (canAdd(d)) return 'add'
  }
  return valid ? 'submit' : 'none'
}

const sameRequest = (a: McqGenerateRequest | null, b: McqGenerateRequest) =>
  !!a &&
  a.question === b.question &&
  (a.answer ?? null) === (b.answer ?? null) &&
  a.slots === b.slots &&
  a.wrong.length === b.wrong.length &&
  a.wrong.every((w, i) => w === b.wrong[i])

/**
 * Applies a generation result only to the draft it was requested for: when the current question and
 * draft would no longer send `sent` (the question changed, rows changed, or the draft was replaced,
 * e.g. by a new empty one after submit), the late result is dropped and null is returned.
 */
export function applyGeneratedIfCurrent(sent: McqGenerateRequest, question: string, d: McqDraft, g: McqGeneratedOptions): McqDraft | null {
  return sameRequest(generateRequest(question, d), sent) ? applyGenerated(d, g) : null
}

/** What the question rework chat gets about the draft: its question, filled answer and wrong options, and the reason. */
export function reworkContext(question: string, d: McqDraft, reason: string): QuestionReworkContext {
  const answer = answerOf(d).trim()
  return { question: question.trim(), answer: answer || null, wrong: d.options.slice(1).flatMap((o) => (o.text.trim() ? [o.text.trim()] : [])), reason }
}
