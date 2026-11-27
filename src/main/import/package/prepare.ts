/**
 * Turns a package import plan into what the commit writes (run in the package worker, never on the main thread):
 * each planned card with the FSRS parameters of its target deck and, with history on, its replayed review history as
 * ready-to-store JSON, within PACKAGE_IMPORT_MAX_REVIEWS entries per import. See the t104 design, "Preparing the
 * commit".
 */
import type { FsrsSettings, Grade, SuspendReason } from '@shared/types'
import { replayHistory, type ReplayedReview } from '../../domain/replay'
import type { PackageImage } from './media'
import type { FullPackagePlan, PlannedPackageCard } from './plan'

/** Most review-log entries one package import writes, so its transaction stays short (about 15 µs each). */
export const PACKAGE_IMPORT_MAX_REVIEWS = 250_000

/** What the commit needs to schedule cards as they will be scheduled in the database. */
export interface PackageSchedule {
  /** The global scheduling settings now. */
  fsrs: FsrsSettings
  /** Each existing deck's effective desired retention override (its own or an ancestor's), or null for none. */
  retentions: Record<string, number | null>
  /** Bring review history. */
  history: boolean
  /** Defaults to PACKAGE_IMPORT_MAX_REVIEWS. */
  maxReviews?: number
}

/**
 * A card's kept history as stored: `states[0]` is the state before its first kept entry and `states[i + 1]` the state
 * after entry `i` (JSON of `StoredFsrs`); the last state is the card's schedule, due at `due`.
 */
export interface PreparedHistory {
  states: string[]
  ratings: Grade[]
  reviewedAt: string[]
  answerMs: (number | null)[]
  due: string
  /** Replayed entries of this card left out by the entry cap (its oldest). */
  dropped: number
}

export interface PreparedPackageCard {
  question: string
  answer: string
  deckId: string | null
  newDeck?: { parentId: string | null; names: string[] }
  deckName: string
  tags: string[]
  suspended: SuspendReason | null
  /** The desired retention its history was replayed with. */
  retention: number
  /** Null with history off or no replayable entries: the card starts new. */
  history: PreparedHistory | null
}

export interface PreparedPackageImport {
  cards: PreparedPackageCard[]
  images: PackageImage[]
  needsFallback: boolean
  /** The settings the histories were replayed with (desired retention per card in `retention`). */
  fsrs: FsrsSettings
  history: boolean
  /** Review-log entries to write, and replayed entries left out by the cap. */
  reviews: number
  reviewsDropped: number
}

/** The desired retention a planned card's deck will have: its existing deck's, or a new deck's parent's (inherited). */
function retentionFor(card: PlannedPackageCard, schedule: PackageSchedule): number {
  const deckId = card.deckId ?? card.newDeck?.parentId ?? null
  const override = deckId ? schedule.retentions[deckId] : null
  return override ?? schedule.fsrs.desiredRetention
}

export function preparePackageImport(plan: FullPackagePlan, schedule: PackageSchedule): PreparedPackageImport {
  const max = schedule.maxReviews ?? PACKAGE_IMPORT_MAX_REVIEWS
  const replays: (ReplayedReview[] | null)[] = []
  const retentions: number[] = []
  let total = 0
  for (const card of plan.cards) {
    const retention = retentionFor(card, schedule)
    retentions.push(retention)
    if (!schedule.history || !card.reviews.length) {
      replays.push(null)
      continue
    }
    const { entries } = replayHistory(card.reviews, { ...schedule.fsrs, desiredRetention: retention }, plan.schedulerVersion)
    replays.push(entries.length ? entries : null)
    total += entries.length
  }

  // Past the cap, keep the newest entries overall (ties: later in its card first), so each card keeps a suffix.
  const keepFrom: number[] = replays.map(() => 0)
  if (total > max) {
    const ranked: { at: number; card: number; i: number }[] = []
    replays.forEach((entries, card) => entries?.forEach((e, i) => ranked.push({ at: Date.parse(e.reviewedAt), card, i })))
    ranked.sort((a, b) => b.at - a.at || b.i - a.i)
    const kept = replays.map((e) => e?.length ?? 0)
    for (let r = max; r < ranked.length; r++) kept[ranked[r].card]--
    replays.forEach((entries, card) => {
      keepFrom[card] = (entries?.length ?? 0) - kept[card]
    })
  }

  let reviews = 0
  let reviewsDropped = 0
  const cards = plan.cards.map((card, n): PreparedPackageCard => {
    const entries = replays[n]
    let history: PreparedHistory | null = null
    if (entries) {
      const from = keepFrom[n]
      const kept = entries.slice(from)
      const final = entries[entries.length - 1].after
      const states = kept.length ? [JSON.stringify(kept[0].before), ...kept.map((e) => JSON.stringify(e.after))] : [JSON.stringify(final)]
      history = {
        states,
        ratings: kept.map((e) => e.rating),
        reviewedAt: kept.map((e) => e.reviewedAt),
        answerMs: kept.map((e) => e.answerMs),
        due: final.due,
        dropped: from
      }
      reviews += kept.length
      reviewsDropped += from
    }
    const out: PreparedPackageCard = {
      question: card.question,
      answer: card.answer,
      deckId: card.deckId,
      deckName: card.deckName,
      tags: card.tags,
      suspended: card.suspended,
      retention: retentions[n],
      history
    }
    if (card.newDeck) out.newDeck = card.newDeck
    return out
  })
  return { cards, images: plan.images, needsFallback: plan.needsFallback, fsrs: schedule.fsrs, history: schedule.history, reviews, reviewsDropped }
}
