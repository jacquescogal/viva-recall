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
  /** Physical key (e.g. `Digit3`), so section shortcuts work on layouts where the digit row types other characters. */
  code?: string
  /** Modifier state, where the event has it (e.g. AltGraph, which Windows reports as Ctrl+Alt). */
  getModifierState?(key: string): boolean
}

export type KeyAction = 'enter' | 'newline' | 'escape' | 'confirm' | 'left' | 'right' | 'undo' | { rate: 1 | 2 | 3 | 4 } | null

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
  // Undo: ⌘Z on macOS, Ctrl+Z elsewhere (not both), no Shift or Alt. Callers leave it to text fields.
  if ((e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ') && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) {
    return e.shiftKey || e.altKey ? null : 'undo'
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

/** An app-wide shortcut: open the Nth sidebar section (1-based), or open the shortcuts help. */
export type GlobalKey = { section: number } | 'help' | null

/**
 * App-wide shortcuts. ⌘+digit (macOS) or Ctrl+digit (elsewhere), with no other modifier, is a section
 * shortcut: the digit (1–9) is read from the physical key (`Digit3`) or, failing that, the character.
 * `?` with no ⌘/Ctrl/Alt (Shift is how it's typed) opens the shortcuts help. Held keys and IME composition
 * never count. Callers still have to skip events while a text field has focus (see `isTypingTarget`).
 */
export function globalKey(e: KeyLike, { mac }: { mac: boolean }): GlobalKey {
  if (e.isComposing || e.keyCode === 229 || e.repeat) return null
  if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) return 'help'
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (!mod || e.altKey || e.shiftKey) return null
  const digit = /^Digit([1-9])$/.exec(e.code ?? '')?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null)
  return digit ? { section: Number(digit) } : null
}

/** How the Nth section shortcut is written in hints: "⌘3" on macOS, "Ctrl+3" elsewhere. */
export const sectionKeyLabel = (n: number, mac: boolean): string => (mac ? `⌘${n}` : `Ctrl+${n}`)

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
