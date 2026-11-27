import type { NoteFields, NoteKind } from './types'

/**
 * Note field rules and how a note's fields become its cards' text, per note kind. Cards keep materialised copies of
 * the derived question and answer; editing a note re-derives them. A new note kind adds its branch here (cloze notes
 * derive one card per gap number).
 */

/** A reverse note's fields, in order. */
export const REVERSE_FIELDS = ['front', 'back'] as const

/** One card a note derives: its ordinal in the note and its text. */
export interface DerivedCard {
  ord: number
  question: string
  answer: string
}

export type NoteFieldsResult = { ok: true; value: NoteFields } | { ok: false; errors: string[] }

/** Trims a reverse note's fields; both front and back are required and nothing else is allowed. */
function validateReverse(fields: Record<string, unknown>): NoteFieldsResult {
  const errors: string[] = []
  for (const k of Object.keys(fields)) if (!(REVERSE_FIELDS as readonly string[]).includes(k)) errors.push(`Unknown field: ${k}`)
  const value: NoteFields = {}
  for (const k of REVERSE_FIELDS) {
    const v = fields[k]
    const t = typeof v === 'string' ? v.trim() : ''
    if (!t) errors.push(`The ${k} can’t be blank`)
    value[k] = t
  }
  return errors.length ? { ok: false, errors } : { ok: true, value }
}

/** Checks and trims a note's fields for its kind. */
export function validateNoteFields(kind: NoteKind, fields: Record<string, unknown>): NoteFieldsResult {
  if (kind === 'reverse') return validateReverse(fields)
  return { ok: false, errors: [`${kind} notes are not supported yet`] }
}

/** The cards a note's (valid) fields derive, in ord order. */
export function deriveNoteCards(kind: NoteKind, fields: NoteFields): DerivedCard[] {
  if (kind === 'reverse')
    return [
      { ord: 0, question: fields.front, answer: fields.back },
      { ord: 1, question: fields.back, answer: fields.front }
    ]
  throw new Error(`${kind} notes are not supported yet`)
}

/**
 * The note fields a direct edit of one card's text means, or null when this note kind can't be edited through a
 * card (edit the note instead). Reverse: ord 0's question is the front, ord 1's question is the back.
 */
export function fieldsFromCardText(kind: NoteKind, ord: number, question: string, answer: string): NoteFields | null {
  if (kind !== 'reverse') return null
  return ord === 0 ? { front: question, back: answer } : { front: answer, back: question }
}
