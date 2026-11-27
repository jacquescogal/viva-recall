/**
 * Cloze passage editing helpers for every passage editor (Write cards, a cloze card's Edit card tab), as pure
 * functions so they can be tested without a DOM. `useGapShortcut` wires the gap shortcut to a field.
 *
 * MOD+Shift+C (MOD = ⌘ on macOS, Ctrl elsewhere) makes a gap numbered one above the passage's highest gap number;
 * MOD+Alt+Shift+C makes one with the highest number itself. Passage syntax and its errors: `@shared/cloze`.
 */
import { parseCloze } from '@shared/cloze'
import type { KeyLike } from './keys'

/** Which gap number a key asks for: the next one, the same as the highest, or none (not the gap shortcut). */
export type GapKey = 'next' | 'same' | null

/**
 * The gap shortcut in a keydown, or null. Reads the physical key (`code` KeyC) first, since Option/Alt changes the
 * typed character on macOS. Held keys and IME composition never act.
 */
export function clozeKey(e: KeyLike, { mac }: { mac: boolean }): GapKey {
  if (e.isComposing || e.keyCode === 229 || e.repeat) return null
  // AltGr reports as Ctrl+Alt on Windows; AltGr+Shift+C types a character (e.g. Ć) on some layouts, so leave it alone.
  if (e.getModifierState?.('AltGraph')) return null
  const isC = e.code ? e.code === 'KeyC' : e.key === 'c' || e.key === 'C'
  if (!isC || !e.shiftKey) return null
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (!mod) return null
  return e.altKey ? 'same' : 'next'
}

const GAP_NUMBER = /\{\{c(\d+)::/g

/** The highest gap number written in `text`, or 0. Works on a passage that doesn't parse yet (e.g. an empty gap). */
export function highestGap(text: string): number {
  let max = 0
  for (const m of text.matchAll(GAP_NUMBER)) max = Math.max(max, Number(m[1]))
  return max
}

export interface GapEdit {
  text: string
  /** The selection to put in the field afterwards (equal for a caret). */
  start: number
  end: number
  /** The edit as one replacement: `text` is the old text with `[from, to)` replaced by `insert`. */
  from: number
  to: number
  insert: string
}

/**
 * Wraps `text[start, end)` in a gap, or inserts an empty gap at the caret when nothing is selected. `next` numbers it
 * one above the highest gap number (c1 in a passage without gaps), `same` uses the highest (c1 without gaps). Spaces
 * at either end of the selection stay outside the gap. The caret ends after the new gap, or inside an empty one.
 */
export function insertGap(text: string, start: number, end: number, which: 'next' | 'same'): GapEdit {
  const from = Math.min(start, end)
  let to = Math.max(start, end)
  let a = from
  while (a < to && /\s/.test(text[a])) a++
  while (to > a && /\s/.test(text[to - 1])) to--
  // A selection of only spaces counts as no selection; the gap goes where it started.
  if (a === to) a = to = from
  const high = highestGap(text)
  const n = which === 'next' ? high + 1 : Math.max(1, high)
  const open = `{{c${n}::`
  const inner = text.slice(a, to)
  const insert = open + inner + '}}'
  const out = text.slice(0, a) + insert + text.slice(to)
  const caret = inner ? a + insert.length : a + open.length
  return { text: out, start: caret, end: caret, from: a, to, insert }
}

/** The live hint for a passage: how many cards it makes, or its problems. */
export function clozeSummary(text: string): { ok: true; cards: number; message: string } | { ok: false; errors: string[] } {
  const p = parseCloze(text)
  if (!p.ok) return p
  const n = p.numbers.length
  return { ok: true, cards: n, message: `Makes ${n} card${n === 1 ? '' : 's'}` }
}
