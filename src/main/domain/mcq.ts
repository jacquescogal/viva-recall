import type { Grade, McqOptions } from '@shared/types'

/** Options are unique under this normalisation (see the multiple-choice option rules). */
const norm = (s: string) => s.trim().toLowerCase()

/** Index of `text` among the options under the option normalisation, or -1. */
const optionIndex = (options: readonly string[], text: string) => options.findIndex((o) => norm(o) === norm(text))

/** True when `text` is one of the options (trimmed, case-insensitive). */
export const isOption = (mcq: Pick<McqOptions, 'options'>, text: string): boolean => optionIndex(mcq.options, text) >= 0

export interface ChoiceMark {
  verdict: 'correct' | 'wrong'
  /** Good for a correct choice, Again for a wrong one. */
  rating: Grade
  /** Index of the chosen option in the card's stored order. */
  chosen: number
  correct: number
  reason: string
}

/**
 * The multiple-choice marking rule, shared by study and exam mode. The choice is identified by its
 * option text, never by where it was displayed. Throws when the text is not one of the options
 * (e.g. the card was edited after the options were shown).
 */
export function markChoice(mcq: McqOptions, chosenText: string): ChoiceMark {
  const chosen = optionIndex(mcq.options, chosenText)
  if (chosen < 0) throw new Error('That option is no longer on this card. It may have been edited; start a new session.')
  const ok = chosen === mcq.correct
  return {
    verdict: ok ? 'correct' : 'wrong',
    rating: ok ? 3 : 1,
    chosen,
    correct: mcq.correct,
    reason: ok ? `Chose "${mcq.options[chosen]}"` : `Chose "${mcq.options[chosen]}"; the correct option is "${mcq.options[mcq.correct]}"`
  }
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
