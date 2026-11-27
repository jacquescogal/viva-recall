import type { DailyLimits, HeldBack } from '@shared/types'

/** How a card counts for daily limits: never reviewed (new), in review, or being learned/relearned. */
export type LimitKind = 'new' | 'learning' | 'review'
export type CountedKind = Exclude<LimitKind, 'learning'>

export const DEFAULT_LIMITS: DailyLimits = { newPerDay: 30, reviewsPerDay: 300 }

/** FSRS state number (0 New, 1 Learning, 2 Review, 3 Relearning) → limit kind. Unknown states count as learning. */
export function kindOfState(state: unknown): LimitKind {
  if (state === 0) return 'new'
  if (state === 2) return 'review'
  return 'learning'
}

export interface Candidate {
  cardId: string
  deckId: string
  kind: LimitKind
}

export interface AdmitInput<C extends Candidate> {
  /** Due cards in due order. */
  candidates: C[]
  /** Every deck's parent (null = top level). Decks missing from the map count as top-level. */
  parents: Map<string, string | null>
  /** Per-deck overrides; a null or missing value uses `global`. */
  overrides: Map<string, { newPerDay: number | null; reviewsPerDay: number | null }>
  global: DailyLimits
  /** Reviews done today per deck (the card's own deck only), by kind. Ancestors are added up here. */
  doneToday: Map<string, { new: number; review: number }>
  /**
   * The selected decks. A card's limits are those of its deck and each ancestor up to the highest selected deck
   * above it. null (nothing selected) applies every ancestor.
   */
  roots: Set<string> | null
}

/** A deck and its ancestors, nearest first; stops on a missing parent or a cycle. */
export function ancestry(deckId: string, parents: Map<string, string | null>): string[] {
  const chain: string[] = []
  const seen = new Set<string>()
  for (let d: string | null | undefined = deckId; d && !seen.has(d); d = parents.get(d)) {
    seen.add(d)
    chain.push(d)
  }
  return chain
}

/** The decks whose limits apply to a card in `deckId`. */
function limitChain(deckId: string, parents: Map<string, string | null>, roots: Set<string> | null): string[] {
  const chain = ancestry(deckId, parents)
  if (!roots) return chain
  let top = -1
  chain.forEach((d, i) => {
    if (roots.has(d)) top = i
  })
  return top < 0 ? chain.slice(0, 1) : chain.slice(0, top + 1)
}

/**
 * Today's limited queue: walks the candidates in order, always admitting learning cards, and admitting a new or
 * review card only while every deck on its limit chain has allowance left for that kind (using one from each).
 */
export function admit<C extends Candidate>(input: AdmitInput<C>): { admitted: C[]; heldBack: HeldBack } {
  const { candidates, parents, overrides, global, doneToday, roots } = input
  // Done today per deck, including its subdecks.
  const done = new Map<string, { new: number; review: number }>()
  for (const [deckId, counts] of doneToday) {
    for (const d of ancestry(deckId, parents)) {
      const t = done.get(d) ?? { new: 0, review: 0 }
      t.new += counts.new
      t.review += counts.review
      done.set(d, t)
    }
  }
  const remaining = new Map<string, number>()
  const left = (deckId: string, kind: CountedKind): number => {
    const key = `${kind}:${deckId}`
    let r = remaining.get(key)
    if (r === undefined) {
      const o = overrides.get(deckId)
      const limit = kind === 'new' ? (o?.newPerDay ?? global.newPerDay) : (o?.reviewsPerDay ?? global.reviewsPerDay)
      r = Math.max(0, limit - (done.get(deckId)?.[kind] ?? 0))
      remaining.set(key, r)
    }
    return r
  }
  const admitted: C[] = []
  const heldBack: HeldBack = { new: 0, review: 0 }
  for (const c of candidates) {
    if (c.kind === 'learning') {
      admitted.push(c)
      continue
    }
    const kind = c.kind
    const chain = limitChain(c.deckId, parents, roots)
    if (chain.every((d) => left(d, kind) > 0)) {
      for (const d of chain) remaining.set(`${kind}:${d}`, left(d, kind) - 1)
      admitted.push(c)
    } else heldBack[kind]++
  }
  return { admitted, heldBack }
}
