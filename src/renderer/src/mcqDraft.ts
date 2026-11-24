/** Pure state for the multiple-choice option list editor (Write cards and Card detail). */
import { MCQ_MAX_OPTIONS, MCQ_MIN_OPTIONS, validateMcq } from '@shared/mcq'
import type { McqOptionInput, McqOptions } from '@shared/types'

export type McqOptionDraft = { id: number; text: string }

/** Options in display order, with a stable id per row, and the id of the correct one. */
export type McqDraft = { options: McqOptionDraft[]; correct: number | null; nextId: number }

export const DEFAULT_SLOTS = 3

export function newDraft(slots = DEFAULT_SLOTS): McqDraft {
  return { options: Array.from({ length: slots }, (_, id) => ({ id, text: '' })), correct: null, nextId: slots }
}

/** A draft holding a saved card's options. */
export function draftFromMcq(mcq: McqOptions): McqDraft {
  return {
    options: mcq.options.map((text, id) => ({ id, text })),
    correct: mcq.correct >= 0 && mcq.correct < mcq.options.length ? mcq.correct : null,
    nextId: mcq.options.length
  }
}

export const canAdd = (d: McqDraft) => d.options.length < MCQ_MAX_OPTIONS
export const canRemove = (d: McqDraft) => d.options.length > MCQ_MIN_OPTIONS

export function addOption(d: McqDraft): McqDraft {
  if (!canAdd(d)) return d
  return { ...d, options: [...d.options, { id: d.nextId, text: '' }], nextId: d.nextId + 1 }
}

export function removeOption(d: McqDraft, index: number): McqDraft {
  const gone = d.options[index]
  if (!gone || !canRemove(d)) return d
  return { ...d, options: d.options.filter((_, i) => i !== index), correct: d.correct === gone.id ? null : d.correct }
}

export function setOptionText(d: McqDraft, index: number, text: string): McqDraft {
  if (!d.options[index]) return d
  return { ...d, options: d.options.map((o, i) => (i === index ? { ...o, text } : o)) }
}

export function chooseCorrect(d: McqDraft, index: number): McqDraft {
  const o = d.options[index]
  return o ? { ...d, correct: o.id } : d
}

/** The options as sent over IPC: blank slots dropped, the correct flag on the chosen one. */
export function toInputs(d: McqDraft): McqOptionInput[] {
  return d.options.filter((o) => o.text.trim()).map((o) => ({ text: o.text, correct: o.id === d.correct }))
}

/** The rules the draft breaks (empty when it can be submitted), using the same rules as the backend. */
export function draftErrors(question: string, d: McqDraft): string[] {
  const v = validateMcq(question, toInputs(d))
  return v.ok ? [] : v.errors
}

/** True when the draft would save something different from the card's current question and options. */
export function draftChanged(question: string, d: McqDraft, savedQuestion: string, saved: McqOptions | null): boolean {
  if (!saved) return true
  if (question.trim() !== savedQuestion.trim()) return true
  const inputs = toInputs(d)
  if (inputs.length !== saved.options.length) return true
  return inputs.some((o, i) => o.text.trim() !== saved.options[i] || o.correct !== (i === saved.correct))
}

export type EnterAction = { focus: number } | 'add' | 'submit' | 'none'

/**
 * What plain Enter in option `index` does: a filled option moves on to the next one (adding a slot
 * after the last while there is room); an empty one, or a full list, submits when the card is valid.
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
