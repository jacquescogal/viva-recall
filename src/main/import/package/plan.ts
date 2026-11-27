/**
 * Plans a deck package (.apkg) import without touching the database, in the spirit of `../plan.ts`: package contents
 * (from `readPackage`), the images they reference (from `inspectPackageMedia`) and what the database already holds
 * become the cards to create, with counts, per-note-type summaries, samples and skipped reasons. Used for both the
 * preview and the commit.
 *
 * - The app has free cards only (R-040): a standard note's template-0 card becomes one free card. Its template-1
 *   (reverse) card and cards at templates 2+ are skipped and counted; a note without a template-0 card is skipped.
 *   Cloze note types' notes are skipped and counted.
 * - Text: every field goes through `htmlToSource`, so planned text is formatting source the shared parser reads back.
 *   A field over PACKAGE_FIELD_MAX_CHARS makes its note invalid.
 * - Each planned card keeps its package card (note guid, ordinal, scheduling state) and review log entries, so the
 *   import can bring review history.
 * - Hostile contents never make this throw anything but a PackageError (the card limit).
 */
import { mediaRefs } from '@shared/richText'
import { sortTags, tagKey } from '@shared/tags'
import type {
  PackageFieldMapping,
  PackageImportOptions,
  PackageImportPlan,
  PackageNoteTypeSummary,
  PackageSampleNote,
  PackageSkipCount,
  PackageSkipReason,
  SuspendReason
} from '@shared/types'
import { htmlToSource, type SourceField } from '../clean'
import { createDeckResolver, deckLevels, questionKey, rowTags, type DeckTarget, type ExistingCards } from '../plan'
import { PACKAGE_FIELD_MAX_CHARS, type PackageImage, type PackageImages, type PackageImageSkip } from './media'
import { PackageError, type PackageCard, type PackageContents, type PackageNote, type PackageNoteType, type PackageReview } from './types'

/** Most cards one package import may create (a human decision): more is refused, never truncated. */
export const PACKAGE_IMPORT_MAX_CARDS = 50_000
export { PACKAGE_FIELD_MAX_CHARS }

const SAMPLE_SIZE = 5
/** The package's "suspended" queue. */
const QUEUE_SUSPENDED = -1

/** What the preview says about each skip reason. Never names another app. */
export const PACKAGE_SKIP_MESSAGES: Record<PackageSkipReason, string> = {
  cloze: 'Cloze notes aren’t supported, so they aren’t imported.',
  reverseOnly: 'Notes with only a reverse card aren’t supported, so they aren’t imported.',
  invalid: 'Notes with an empty question or answer, or a field over 1 MB, aren’t imported.',
  duplicate: 'Notes whose question is already in their deck, or earlier in this package, aren’t imported.',
  missingNoteType: 'Notes whose note type is missing from the package aren’t imported.',
  noCards: 'Notes with no cards aren’t imported.',
  reverse: 'Reverse cards aren’t supported: only each note’s front-to-back card is imported.',
  extraTemplates: 'Only one card per note is imported: cards from a note’s other card templates, and repeated cards, are skipped.'
}
const NOTE_REASONS = ['cloze', 'reverseOnly', 'invalid', 'duplicate', 'missingNoteType', 'noCards'] as const
const CARD_REASONS = ['reverse', 'extraTemplates'] as const
type NoteReason = (typeof NOTE_REASONS)[number]
type CardReason = (typeof CARD_REASONS)[number]

/** The package card a planned card comes from: enough to attach its review history and scheduling state. */
export interface PackageCardSource {
  /** The note's guid, stable across exports of the same note. */
  guid: string
  noteId: number
  cardId: number
  /** The package card's ordinal (template index); always 0 for an imported card. */
  ord: number
  queue: number
  type: number
  ivl: number
  due: number
  reps: number
  lapses: number
}

/** One free card to create, from a package note's template-0 card. */
export interface PlannedPackageCard {
  noteTypeId: number
  /** Formatting source. */
  question: string
  answer: string
  /** Null: a new deck, created as `newDeck` says, or the fallback deck still to be chosen (`deckName` empty). */
  deckId: string | null
  newDeck?: { parentId: string | null; names: string[] }
  deckName: string
  tags: string[]
  suspended: SuspendReason | null
  source: PackageCardSource
  /** The source card's review log entries, oldest first. */
  reviews: PackageReview[]
  /** Media hashes the card's text references, each once. */
  images: string[]
}

export interface FullPackagePlan extends PackageImportPlan {
  cards: PlannedPackageCard[]
  /** The images the planned cards reference, once each, to read again from the package and store. */
  images: PackageImage[]
  /** From the contents, to interpret the sources' `due` days and review entries' `ease`. */
  createdAt: number
  schedulerVersion: number
}

/** A note type's default mapping: the first field is the question and the second (or, alone, the first) the answer. */
export function defaultMapping(nt: PackageNoteType): PackageFieldMapping {
  return { question: 0, answer: nt.fieldNames.length > 1 ? 1 : 0 }
}

const skipCounts = (notes: Record<NoteReason, number>, cards: Record<CardReason, number>): PackageSkipCount[] => [
  ...NOTE_REASONS.filter((r) => notes[r] > 0).map((r) => ({ reason: r, count: notes[r], unit: 'notes' as const, message: PACKAGE_SKIP_MESSAGES[r] })),
  ...CARD_REASONS.filter((r) => cards[r] > 0).map((r) => ({ reason: r, count: cards[r], unit: 'cards' as const, message: PACKAGE_SKIP_MESSAGES[r] }))
]

const zeroNotes = (): Record<NoteReason, number> => ({ cloze: 0, reverseOnly: 0, invalid: 0, duplicate: 0, missingNoteType: 0, noCards: 0 })
const zeroCards = (): Record<CardReason, number> => ({ reverse: 0, extraTemplates: 0 })

/**
 * Plans a package import. `images` is `inspectPackageMedia`'s result for these contents (a source it doesn't know is
 * missing). Throws a `too_many_cards` PackageError when the plan would create more than PACKAGE_IMPORT_MAX_CARDS.
 */
export function buildPackagePlan(
  contents: PackageContents,
  options: PackageImportOptions,
  existing: ExistingCards,
  images: PackageImages
): FullPackagePlan {
  const noteTypes = new Map(contents.noteTypes.map((nt) => [nt.id, nt]))
  const deckNames = new Map(contents.decks.map((d) => [d.id, d.name]))
  const cardsByNote = new Map<number, PackageCard[]>()
  for (const c of contents.cards) {
    const list = cardsByNote.get(c.noteId)
    if (list) list.push(c)
    else cardsByNote.set(c.noteId, [c])
  }
  const reviewsByCard = new Map<number, PackageReview[]>()
  for (const r of contents.reviews) {
    const list = reviewsByCard.get(r.cardId)
    if (list) list.push(r)
    else reviewsByCard.set(r.cardId, [r])
  }

  interface TypeState {
    summary: PackageNoteTypeSummary
    notes: Record<NoteReason, number>
    cards: Record<CardReason, number>
  }
  const states = new Map<number, TypeState>()
  const stateOf = (nt: PackageNoteType): TypeState => {
    let st = states.get(nt.id)
    if (!st) {
      const mapping = options.mappings?.[String(nt.id)] ?? defaultMapping(nt)
      const summary: PackageNoteTypeSummary = { id: nt.id, name: nt.name, cloze: nt.isCloze, fieldNames: nt.fieldNames, mapping, notes: 0, plannedNotes: 0, skipped: [], sample: null }
      st = { summary, notes: zeroNotes(), cards: zeroCards() }
      states.set(nt.id, st)
    }
    return st
  }
  for (const nt of contents.noteTypes) stateOf(nt)

  const decks = createDeckResolver(existing, options.fallbackDeckId)
  const seen = new Set(existing.questions.map((q) => `id:${q.deck_id}\u0000${questionKey(q.question)}`))

  // One lookup per planned hash, however many images a note references.
  const imagesByHash = new Map<string, PackageImage>()
  for (const info of images.values()) if (info.ok && !imagesByHash.has(info.hash)) imagesByHash.set(info.hash, info)
  const resolveImage = (src: string): string | null => {
    const info = images.get(src)
    return info?.ok ? info.hash : null
  }

  const cards: PlannedPackageCard[] = []
  const samples: PackageSampleNote[] = []
  const skipped = zeroNotes()
  const skippedCards = zeroCards()
  const media = { images: 0, tooLarge: 0, unsupported: 0, damaged: 0, missing: 0, sounds: 0, formattingDropped: 0 }
  const plannedImages = new Map<string, PackageImage>()
  const tagKeys = new Set<string>()
  let droppedTags = 0
  let needsFallback = false
  let suspended = 0
  const history = { cards: 0, reviews: 0 }

  for (const note of contents.notes) {
    const nt = noteTypes.get(note.noteTypeId)
    if (!nt) {
      skipped.missingNoteType++
      continue
    }
    const st = stateOf(nt)
    st.summary.notes++
    const skipNote = (reason: NoteReason) => {
      skipped[reason]++
      st.notes[reason]++
    }
    if (nt.isCloze) {
      skipNote('cloze')
      continue
    }
    const noteCards = cardsByNote.get(note.id) ?? []
    // The lowest-id card at template 0, should a damaged package hold several.
    const front = noteCards.filter((c) => c.ord === 0).sort((a, b) => a.id - b.id)[0]
    if (!front) {
      skipNote(noteCards.some((c) => c.ord === 1) ? 'reverseOnly' : 'noCards')
      continue
    }

    const { mapping } = st.summary
    let q: SourceField | null
    let a: SourceField | null
    try {
      q = convert(note, mapping.question, resolveImage)
      a = convert(note, mapping.answer, resolveImage)
    } catch {
      // Not expected: conversion is total. A hostile field must never stop the whole plan.
      q = a = null
    }
    const question = q?.text.trim() ?? ''
    const answer = a?.text.trim() ?? ''
    if (!q || !a || !question || !answer) {
      skipNote('invalid')
      continue
    }

    const deckName = deckNames.get(front.originalDeckId || front.deckId)
    const target: DeckTarget = decks.resolve(deckName === undefined ? [] : deckLevels(deckName))
    if (target.key === 'fallback') needsFallback = true
    const key = `${target.key}\u0000${questionKey(question)}`
    if (seen.has(key)) {
      skipNote('duplicate')
      continue
    }
    seen.add(key)
    decks.commit(target)

    for (const c of noteCards) {
      if (c === front) continue
      // A second template-0 card (a damaged package) counts with the further templates.
      const reason: CardReason = c.ord === 1 ? 'reverse' : 'extraTemplates'
      skippedCards[reason]++
      st.cards[reason]++
    }
    const tagged = rowTags(note.tags.join(' '))
    for (const t of tagged.tags) tagKeys.add(tagKey(t))
    droppedTags += tagged.dropped
    for (const c of [q, a]) {
      media.sounds += c.sounds
      for (const src of c.imagesDropped) media[skipReason(images, src)]++
    }
    if (q.formattingDropped || a.formattingDropped) media.formattingDropped++

    const reviews = reviewsByCard.get(front.id) ?? []
    const planned: PlannedPackageCard = {
      noteTypeId: nt.id,
      question,
      answer,
      deckId: target.deckId,
      deckName: target.deckName,
      tags: tagged.tags,
      suspended: front.queue === QUEUE_SUSPENDED ? 'user' : null,
      source: sourceOf(note, front),
      reviews,
      // Read back through the parser: exactly the images the stored text will reference.
      images: [...new Set([...mediaRefs(question), ...mediaRefs(answer)])]
    }
    if (target.newDeck) planned.newDeck = target.newDeck
    for (const hash of planned.images) {
      if (plannedImages.has(hash)) continue
      const info = imagesByHash.get(hash)
      if (info) plannedImages.set(hash, { name: info.name, index: info.index, bytes: info.bytes, hash: info.hash, mime: info.mime })
    }
    cards.push(planned)
    if (planned.suspended) suspended++
    if (reviews.length) {
      history.cards++
      history.reviews += reviews.length
    }
    st.summary.plannedNotes++
    const sample = toSample(planned, nt.name)
    st.summary.sample ??= sample
    if (samples.length < SAMPLE_SIZE) samples.push(sample)
  }

  if (cards.length > PACKAGE_IMPORT_MAX_CARDS) {
    throw new PackageError(
      'too_many_cards',
      `This deck package (.apkg) would make ${cards.length.toLocaleString('en')} cards; at most ${PACKAGE_IMPORT_MAX_CARDS.toLocaleString('en')} can be imported at once.`
    )
  }
  media.images = plannedImages.size
  for (const st of states.values()) st.summary.skipped = skipCounts(st.notes, st.cards)

  return {
    noteTypes: [...states.values()].map((st) => st.summary),
    toImport: cards.length,
    suspended,
    history,
    skipped,
    skippedCards,
    skipReasons: skipCounts(skipped, skippedCards),
    newDecks: decks.newDecks(),
    needsFallback,
    tags: { distinct: tagKeys.size, dropped: droppedTags },
    media,
    sample: samples,
    cards,
    images: [...plannedImages.values()],
    createdAt: contents.createdAt,
    schedulerVersion: contents.schedulerVersion
  }
}

/** One mapped field converted. An index that isn't a whole number in range is an empty field; a field over the size cap is null. */
function convert(note: PackageNote, index: number, image: (src: string) => string | null): SourceField | null {
  const raw = Number.isInteger(index) && index >= 0 && index < note.fields.length ? note.fields[index] : ''
  if (typeof raw !== 'string' || raw.length > PACKAGE_FIELD_MAX_CHARS) return null
  return htmlToSource(raw, image)
}

function skipReason(images: PackageImages, src: string): PackageImageSkip {
  const info = images.get(src)
  return info && !info.ok ? info.reason : 'missing'
}

function sourceOf(note: PackageNote, card: PackageCard): PackageCardSource {
  const { id: cardId, ord, queue, type, ivl, due, reps, lapses } = card
  return { guid: note.guid, noteId: note.id, cardId, ord, queue, type, ivl, due, reps, lapses }
}

function toSample(card: PlannedPackageCard, noteTypeName: string): PackageSampleNote {
  return {
    noteTypeName,
    question: card.question,
    answer: card.answer,
    deckName: card.deckName,
    tags: sortTags(card.tags),
    suspended: card.suspended !== null
  }
}
