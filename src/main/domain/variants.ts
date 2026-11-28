import type { Card, CardVariant } from '@shared/types'

/** The question to ask: the card's original (`variant` null) or one of its fresh reworded questions. */
export interface PickedQuestion {
  question: string
  variant: CardVariant | null
}

/**
 * Chooses the question to ask for one showing of a card (question-variants spec, "Which question is asked"). The
 * original on the card's first showing, with "Use reworded questions" off, for multiple choice, and when the card has
 * no fresh reworded question; otherwise the original or a fresh one, each equally likely. Stale reworded questions
 * (and any of another card) are never asked. `rng` is only drawn from when there is a choice to make.
 */
export function pickQuestion(
  card: Pick<Card, 'id' | 'kind' | 'question' | 'use_variants'>,
  variants: readonly CardVariant[],
  isFirstShowing: boolean,
  rng: () => number
): PickedQuestion {
  const original: PickedQuestion = { question: card.question, variant: null }
  if (isFirstShowing || !card.use_variants || card.kind === 'mcq') return original
  const fresh = variants.filter((v) => !v.stale && v.card_id === card.id)
  if (!fresh.length) return original
  const i = Math.min(fresh.length, Math.max(0, Math.floor(rng() * (fresh.length + 1))))
  if (i === 0) return original
  const variant = fresh[i - 1]
  return { question: variant.text, variant }
}
