import { validateNoteFields } from '@shared/cardNotes'
import { parseCloze } from '@shared/cloze'
import { validateMcq } from '@shared/mcq'
import { normaliseTags, sortTags, tagKey, TagError, TAGS_PER_CARD_MAX } from '@shared/tags'
import type { ImportCard, ImportColumn, ImportMapping, ImportOptions, ImportPlan, McqOptions } from '@shared/types'
import { cleanField, isCloze } from './clean'
import { ImportFileError, MAX_IMPORT_ROWS, type ParsedFile } from './delimited'

/** What the database already holds, as far as planning an import needs. */
export interface ExistingCards {
  /** `parent_id` omitted or null: a top-level deck. */
  decks: { id: string; name: string; parent_id?: string | null }[]
  questions: { deck_id: string; question: string }[]
  /** Cloze notes' passages, once per deck their cards are in; omitted: none. */
  clozePassages?: { deck_id: string; text: string }[]
}

export interface PlannedCard extends ImportCard {
  /** Null: goes into a new deck, created as `newDeck` says. */
  deckId: string | null
  /** For a new deck: the deepest existing ancestor (null: top level) and the level names to create below it. */
  newDeck?: { parentId: string | null; names: string[] }
  /** Set for a multiple-choice row; the card is saved ready, never queued. */
  mcq?: McqOptions
  /** Set for a cloze row: `question` is the passage, `answer` the extra, and the note makes `cards` cards. */
  cloze?: { cards: number }
}

export interface FullPlan extends ImportPlan {
  cards: PlannedCard[]
}

const SAMPLE_SIZE = 5
const INVALID_LINES_SHOWN = 20

export const questionKey = (q: string): string => q.toLowerCase().replace(/\s+/g, ' ').trim()
/** Same rule as the deck-name unique index. */
export const deckKey = (name: string): string => name.trim().toLowerCase()

/** Separator between levels of an Anki deck path, e.g. "Biology::Cells". */
export const ANKI_PATH_SEP = '::'
/** Separator for deck paths shown to the user, as elsewhere in the app. */
const DISPLAY_PATH_SEP = ' / '

/** The levels of an Anki deck path, trimmed, with empty levels dropped. */
export const deckLevels = (value: string): string[] =>
  value
    .split(ANKI_PATH_SEP)
    .map((l) => l.trim())
    .filter(Boolean)

/** Each deck's names from the top-level deck down, joined by `sep`. A missing parent or a cycle ends the path. */
export function deckPathMap(decks: { id: string; name: string; parent_id?: string | null }[], sep: string): Map<string, string> {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const out = new Map<string, string>()
  for (const d of decks) {
    const names: string[] = []
    const seen = new Set<string>()
    for (let cur: typeof d | undefined = d; cur && !seen.has(cur.id); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined) {
      seen.add(cur.id)
      names.unshift(cur.name)
    }
    out.set(d.id, names.join(sep))
  }
  return out
}

const QUESTION_NAMES = ['question', 'front']
const ANSWER_NAMES = ['answer', 'back']

function headerMapping(names: string[]): ImportMapping | null {
  const find = (want: string[]) => names.findIndex((n) => want.includes(n.trim().toLowerCase()))
  const question = find(QUESTION_NAMES)
  const answer = find(ANSWER_NAMES)
  if (question < 0 || answer < 0) return null
  const deck = find(['deck'])
  const options = find(['options'])
  const tags = find(['tags'])
  const mapping: ImportMapping = { question, answer, deck: deck < 0 ? null : deck }
  if (options >= 0) mapping.options = options
  if (tags >= 0) mapping.tags = tags
  return mapping
}

/**
 * One row's tags cell, read as plain text: split on whitespace, each tag checked by the tag rules on its own.
 * A tag that breaks a rule is dropped (not the row), case-insensitive repeats keep the first spelling, and tags
 * past TAGS_PER_CARD_MAX are dropped. `dropped` counts the rule breakers and the overflow. Tags stay in file order.
 */
export function rowTags(cell: string): { tags: string[]; dropped: number } {
  const tags: string[] = []
  const seen = new Set<string>()
  let dropped = 0
  for (const token of cell.split(/\s+/)) {
    let clean: string[]
    try {
      clean = normaliseTags([token], { max: Infinity })
    } catch (e) {
      if (!(e instanceof TagError)) throw e
      dropped++
      continue
    }
    for (const tag of clean) {
      if (seen.has(tagKey(tag))) continue
      seen.add(tagKey(tag))
      if (tags.length < TAGS_PER_CARD_MAX) tags.push(tag)
      else dropped++
    }
  }
  return { tags, dropped }
}

/** Where a planned card goes: an existing deck, new decks below the deepest existing ancestor, or the fallback. */
export interface DeckTarget {
  /** Identifies the target among this plan's cards (for duplicate keys); `'fallback'`: no deck and no fallback deck. */
  key: string
  /** Null: a new deck (`newDeck` says how to create it) or no deck yet (`key` is `'fallback'`). */
  deckId: string | null
  /** Display path, levels joined by " / "; empty for `'fallback'`. */
  deckName: string
  newDeck?: { parentId: string | null; names: string[] }
  /** The new levels this target needs, recorded by `commit` once its card is kept. */
  newLevels: [string, { name: string; path: string }][]
}

/**
 * Resolves deck paths (levels from the top down) against the existing decks, as every import does: walk existing
 * decks level by level, case-insensitively; the first unmatched level and everything below it are new decks. No
 * levels: the fallback deck, if it exists. `commit` records a kept card's new levels so later cards name them the
 * same way; `newDecks` lists them as display paths, parents before subdecks.
 */
export function createDeckResolver(
  existing: Pick<ExistingCards, 'decks'>,
  fallbackDeckId?: string | null
): { resolve(levels: string[]): DeckTarget; commit(target: DeckTarget): void; newDecks(): string[] } {
  const childKey = (parentId: string | null, name: string) => `${parentId ?? ''}\u0000${deckKey(name)}`
  const decksByKey = new Map(existing.decks.map((d) => [childKey(d.parent_id ?? null, d.name), d]))
  const paths = deckPathMap(existing.decks, DISPLAY_PATH_SEP)
  const fallback = existing.decks.find((d) => d.id === fallbackDeckId) ?? null
  /** New deck path key -> its level name and display path, in first-seen order, so parents come before subdecks. */
  const newDecks = new Map<string, { name: string; path: string }>()
  return {
    resolve(levels) {
      const newLevels: DeckTarget['newLevels'] = []
      if (levels.length) {
        let parent: { id: string; name: string } | null = null
        let i = 0
        for (; i < levels.length; i++) {
          const found = decksByKey.get(childKey(parent?.id ?? null, levels[i]))
          if (!found) break
          parent = found
        }
        if (i === levels.length) {
          return { key: `id:${parent!.id}`, deckId: parent!.id, deckName: paths.get(parent!.id) ?? parent!.name, newLevels }
        }
        const parentId = parent?.id ?? null
        const names: string[] = []
        let key = `new:${parentId ?? ''}`
        let path = parent ? (paths.get(parent.id) ?? parent.name) : ''
        for (const level of levels.slice(i)) {
          key += `\u0000${deckKey(level)}`
          // Keep the first spelling seen for a new level, so every card names it the same way.
          const known = newDecks.get(key) ?? { name: level, path: path ? path + DISPLAY_PATH_SEP + level : level }
          names.push(known.name)
          path = known.path
          newLevels.push([key, known])
        }
        return { key, deckId: null, deckName: path, newDeck: { parentId, names }, newLevels }
      }
      if (fallback) return { key: `id:${fallback.id}`, deckId: fallback.id, deckName: paths.get(fallback.id) ?? fallback.name, newLevels }
      return { key: 'fallback', deckId: null, deckName: '', newLevels }
    },
    commit(target) {
      for (const [key, level] of target.newLevels) if (!newDecks.has(key)) newDecks.set(key, level)
    },
    newDecks: () => [...newDecks.values()].map((d) => d.path)
  }
}

/**
 * Plans an import without touching the database: maps columns, cleans fields, plans cloze rows as cloze
 * notes, skips invalid and duplicate rows, and resolves decks. Used for both the preview and the commit.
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
    if (anki.tagsCol !== undefined) mapping.tags = anki.tagsCol
  } else if (hasHeader && namedHeader) mapping = namedHeader
  else mapping = { question: 0, answer: 1, deck: null }

  const html = anki?.html ?? false
  const columns: ImportColumn[] = [...Array(width).keys()].map((index) => ({
    index,
    name: (hasHeader ? rows[0]?.fields[index]?.trim() : anki?.columns?.[index]) || null,
    example: cleanField(data[0]?.fields[index] ?? '', html).text.slice(0, 80),
    // A mapped tags column is read as tags, so it is no longer just metadata.
    metadata: metaCols.has(index) && index !== mapping.tags
  }))
  const decks = createDeckResolver(existing, options.fallbackDeckId)
  const seen = new Set(existing.questions.map((q) => `id:${q.deck_id}\u0000${questionKey(q.question)}`))
  // Cloze rows are compared by passage, in a key space of their own.
  for (const p of existing.clozePassages ?? []) seen.add(`cloze:id:${p.deck_id}\u0000${questionKey(p.text)}`)

  const cards: PlannedCard[] = []
  const skipped = { invalid: 0, duplicate: 0 }
  let clozeNotes = 0
  let clozeCards = 0
  const invalidLines: number[] = []
  let mediaRemoved = 0
  let shortAnswers = 0
  let needsFallback = false
  const tagKeys = new Set<string>()
  let droppedTags = 0

  for (const row of data) {
    const field = (i: number | null) => (i === null ? '' : (row.fields[i] ?? ''))
    const rawQuestion = field(mapping.question)
    const cloze = isCloze(rawQuestion, anki?.notetypeCol !== undefined ? field(anki.notetypeCol) : undefined)
    // Cleaning leaves `{{cN::…}}` markup alone, so the cleaned question is the passage.
    const q = cleanField(rawQuestion, html)
    const a = cleanField(field(mapping.answer), html)
    const o = cleanField(cloze ? '' : field(mapping.options ?? null), html)
    let mcq: McqOptions | undefined
    let clozeCount = 0
    // A cloze row's answer is its note's extra, which may be blank; the passage is checked as createCloze checks it.
    let valid = cloze ? validateNoteFields('cloze', { text: q.text, extra: a.text }).ok : Boolean(q.text && a.text)
    if (valid && cloze) {
      const p = parseCloze(q.text)
      clozeCount = p.ok ? p.numbers.length : 0
    }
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

    const target = decks.resolve(deckLevels(cleanField(field(mapping.deck), false).text))
    if (target.key === 'fallback') needsFallback = true

    const dupKey = `${cloze ? 'cloze:' : ''}${target.key}\u0000${questionKey(q.text)}`
    if (seen.has(dupKey)) {
      skipped.duplicate++
      continue
    }
    seen.add(dupKey)

    decks.commit(target)
    if (q.mediaRemoved || a.mediaRemoved || (mcq && o.mediaRemoved)) mediaRemoved++
    // The short-answer warning is about auto-marking, which multiple-choice cards never use.
    // Cloze cards' answers are their hidden text, short by design, so they are left out too.
    if (!mcq && !cloze && a.text.split(/\s+/).filter(Boolean).length <= 2) shortAnswers++
    const tagged = rowTags(field(mapping.tags ?? null))
    for (const t of tagged.tags) tagKeys.add(tagKey(t))
    droppedTags += tagged.dropped
    const card: PlannedCard = { line: row.line, question: q.text, answer: a.text, deckName: target.deckName, deckId: target.deckId, tags: tagged.tags }
    if (target.newDeck) card.newDeck = target.newDeck
    if (mcq) card.mcq = mcq
    if (cloze) {
      card.cloze = { cards: clozeCount }
      clozeNotes++
      clozeCards += clozeCount
    }
    cards.push(card)
  }

  return {
    columns,
    mapping,
    hasHeader,
    anki: anki !== null,
    toImport: cards.length - clozeNotes + clozeCards,
    skipped,
    clozeNotes,
    clozeCards,
    invalidLines,
    newDecks: decks.newDecks(),
    mediaRemoved,
    shortAnswers,
    sample: cards.slice(0, SAMPLE_SIZE).map(({ line, question, answer, deckName, mcq, tags, cloze }) => ({
      line,
      question,
      answer,
      deckName,
      ...(mcq ? { options: mcq.options } : {}),
      ...(cloze ? { clozeCards: cloze.cards } : {}),
      tags: sortTags(tags)
    })),
    needsFallback,
    tags: { distinct: tagKeys.size, dropped: droppedTags },
    cards
  }
}
