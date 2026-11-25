import { validateMcq } from '@shared/mcq'
import type { ImportCard, ImportColumn, ImportMapping, ImportOptions, ImportPlan, McqOptions } from '@shared/types'
import { cleanField, isCloze } from './clean'
import { ImportFileError, MAX_IMPORT_ROWS, type ParsedFile } from './delimited'

/** What the database already holds, as far as planning an import needs. */
export interface ExistingCards {
  decks: { id: string; name: string }[]
  questions: { deck_id: string; question: string }[]
}

export interface PlannedCard extends ImportCard {
  /** Null: goes into a new deck named `deckName`. */
  deckId: string | null
  /** Set for a multiple-choice row; the card is saved ready, never queued. */
  mcq?: McqOptions
}

export interface FullPlan extends ImportPlan {
  cards: PlannedCard[]
}

const SAMPLE_SIZE = 5
const INVALID_LINES_SHOWN = 20

export const questionKey = (q: string): string => q.toLowerCase().replace(/\s+/g, ' ').trim()
/** Same rule as the deck-name unique index. */
export const deckKey = (name: string): string => name.trim().toLowerCase()

const QUESTION_NAMES = ['question', 'front']
const ANSWER_NAMES = ['answer', 'back']

function headerMapping(names: string[]): ImportMapping | null {
  const find = (want: string[]) => names.findIndex((n) => want.includes(n.trim().toLowerCase()))
  const question = find(QUESTION_NAMES)
  const answer = find(ANSWER_NAMES)
  if (question < 0 || answer < 0) return null
  const deck = find(['deck'])
  const options = find(['options'])
  const mapping: ImportMapping = { question, answer, deck: deck < 0 ? null : deck }
  if (options >= 0) mapping.options = options
  return mapping
}

/**
 * Plans an import without touching the database: maps columns, cleans fields, skips invalid, cloze
 * and duplicate rows, and resolves decks. Used for both the preview and the commit.
 */
export function buildPlan(parsed: ParsedFile, options: ImportOptions, existing: ExistingCards): FullPlan {
  const { rows, anki } = parsed
  const metaCols = new Set([anki?.notetypeCol, anki?.tagsCol, anki?.guidCol].filter((c): c is number => c !== undefined))
  const width = rows.reduce((w, r) => Math.max(w, r.fields.length), 0)

  const namedHeader = !anki && rows.length ? headerMapping(rows[0].fields) : null
  const hasHeader = options.hasHeader ?? namedHeader !== null
  const data = hasHeader ? rows.slice(1) : rows
  if (data.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(`This file has more than ${MAX_IMPORT_ROWS.toLocaleString('en')} rows. Split it and import each part.`)
  }

  let mapping: ImportMapping
  if (options.mapping) mapping = options.mapping
  else if (anki) {
    const noteCols = [...Array(Math.max(width, 2)).keys()].filter((i) => !metaCols.has(i) && i !== anki.deckCol)
    mapping = { question: noteCols[0], answer: noteCols[1], deck: anki.deckCol ?? null }
  } else if (hasHeader && namedHeader) mapping = namedHeader
  else mapping = { question: 0, answer: 1, deck: null }

  const html = anki?.html ?? false
  const columns: ImportColumn[] = [...Array(width).keys()].map((index) => ({
    index,
    name: (hasHeader ? rows[0]?.fields[index]?.trim() : anki?.columns?.[index]) || null,
    example: cleanField(data[0]?.fields[index] ?? '', html).text.slice(0, 80),
    metadata: metaCols.has(index)
  }))
  const decksByKey = new Map(existing.decks.map((d) => [deckKey(d.name), d]))
  const fallback = existing.decks.find((d) => d.id === options.fallbackDeckId) ?? null
  const seen = new Set(existing.questions.map((q) => `id:${q.deck_id}\u0000${questionKey(q.question)}`))

  const cards: PlannedCard[] = []
  const skipped = { invalid: 0, cloze: 0, duplicate: 0 }
  const invalidLines: number[] = []
  const newDecks = new Map<string, string>()
  let mediaRemoved = 0
  let shortAnswers = 0
  let needsFallback = false

  for (const row of data) {
    const field = (i: number | null) => (i === null ? '' : (row.fields[i] ?? ''))
    const rawQuestion = field(mapping.question)
    if (isCloze(rawQuestion, anki?.notetypeCol !== undefined ? field(anki.notetypeCol) : undefined)) {
      skipped.cloze++
      continue
    }
    const q = cleanField(rawQuestion, html)
    const a = cleanField(field(mapping.answer), html)
    const o = cleanField(field(mapping.options ?? null), html)
    let mcq: McqOptions | undefined
    let valid = Boolean(q.text && a.text)
    if (valid && o.text) {
      const texts = o.text.split('\n').map((t) => t.trim()).filter(Boolean)
      const v = validateMcq(q.text, texts.map((text) => ({ text, correct: text === a.text })))
      if (v.ok) mcq = v.value.mcq
      else valid = false
    }
    if (!valid) {
      skipped.invalid++
      if (invalidLines.length < INVALID_LINES_SHOWN) invalidLines.push(row.line)
      continue
    }

    const deckValue = cleanField(field(mapping.deck), false).text
    let target: { key: string; deckId: string | null; deckName: string }
    if (deckValue) {
      const found = decksByKey.get(deckKey(deckValue))
      target = found
        ? { key: `id:${found.id}`, deckId: found.id, deckName: found.name }
        : { key: `new:${deckKey(deckValue)}`, deckId: null, deckName: newDecks.get(deckKey(deckValue)) ?? deckValue }
    } else if (fallback) {
      target = { key: `id:${fallback.id}`, deckId: fallback.id, deckName: fallback.name }
    } else {
      needsFallback = true
      target = { key: 'fallback', deckId: null, deckName: '' }
    }

    const dupKey = `${target.key}\u0000${questionKey(q.text)}`
    if (seen.has(dupKey)) {
      skipped.duplicate++
      continue
    }
    seen.add(dupKey)

    if (target.key.startsWith('new:') && !newDecks.has(deckKey(deckValue))) newDecks.set(deckKey(deckValue), deckValue)
    if (q.mediaRemoved || a.mediaRemoved || (mcq && o.mediaRemoved)) mediaRemoved++
    // The short-answer warning is about auto-marking, which multiple-choice cards never use.
    if (!mcq && a.text.split(/\s+/).filter(Boolean).length <= 2) shortAnswers++
    const card: PlannedCard = { line: row.line, question: q.text, answer: a.text, deckName: target.deckName, deckId: target.deckId }
    if (mcq) card.mcq = mcq
    cards.push(card)
  }

  return {
    columns,
    mapping,
    hasHeader,
    anki: anki !== null,
    toImport: cards.length,
    skipped,
    invalidLines,
    newDecks: [...newDecks.values()],
    mediaRemoved,
    shortAnswers,
    sample: cards.slice(0, SAMPLE_SIZE).map(({ line, question, answer, deckName, mcq }) => ({
      line,
      question,
      answer,
      deckName,
      ...(mcq ? { options: mcq.options } : {})
    })),
    needsFallback,
    cards
  }
}
