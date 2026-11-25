/**
 * Pure keyboard rules shared by the writing, study and dispute screens. In study, number keys choose a
 * multiple-choice option before submitting (`choiceKey`) and rate the card after (`classifyKey`).
 */

/** Enter and rating keys are ignored for this long after a study result appears. */
export const RESULT_GUARD_MS = 300

/** The subset of a KeyboardEvent these rules read, so they can be tested without a DOM. */
export type KeyLike = {
  key: string
  shiftKey?: boolean
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  repeat?: boolean
  isComposing?: boolean
  keyCode?: number
}

export type KeyAction = 'enter' | 'newline' | 'escape' | 'confirm' | 'left' | 'right' | { rate: 1 | 2 | 3 | 4 } | null

export type KeyOptions = {
  /** macOS uses ⌘ for confirm; other platforms use Ctrl. */
  mac: boolean
  /** performance.now() value before which Enter and rating keys are ignored. */
  guardUntil?: number
  now?: number
}

export function classifyKey(e: KeyLike, { mac, guardUntil = 0, now = 0 }: KeyOptions): KeyAction {
  // Part of an IME composition (keyCode 229 covers browsers that fire keydown before isComposing is set).
  if (e.isComposing || e.keyCode === 229) return null
  // Held keys never act.
  if (e.repeat) return null
  const guarded = now < guardUntil
  const mod = mac ? e.metaKey : e.ctrlKey
  const anyMod = e.metaKey || e.ctrlKey || e.altKey

  if (e.key === 'Escape') return 'escape'
  if (e.key === 'Enter') {
    if (mod && !e.shiftKey && !e.altKey) return 'confirm'
    if (anyMod) return null
    if (e.shiftKey) return 'newline'
    return guarded ? null : 'enter'
  }
  if (anyMod || e.shiftKey) return null
  if (e.key === 'ArrowLeft') return 'left'
  if (e.key === 'ArrowRight') return 'right'
  if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
    return guarded ? null : { rate: Number(e.key) as 1 | 2 | 3 | 4 }
  }
  return null
}

/**
 * While a multiple-choice card is being answered, digits 1…`count` (up to 8) choose the option shown
 * at that position: returns its 0-based index, or null for any other key. Unmodified presses only;
 * held keys and IME composition never choose.
 */
export function choiceKey(e: KeyLike, count: number): number | null {
  if (e.isComposing || e.keyCode === 229 || e.repeat) return null
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null
  if (!/^[1-8]$/.test(e.key)) return null
  const n = Number(e.key)
  return n <= count ? n - 1 : null
}

/**
 * Where focus goes in a row of `count` actions. `current` is -1 when no action
 * has focus yet: Right then picks the first and Left the last. Stops at the ends.
 */
export function moveIndex(count: number, current: number, dir: 'left' | 'right'): number {
  if (count === 0) return -1
  if (current < 0) return dir === 'right' ? 0 : count - 1
  return dir === 'right' ? Math.min(count - 1, current + 1) : Math.max(0, current - 1)
}

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
