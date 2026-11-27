/**
 * The one list of the app's keyboard shortcuts, shown by the shortcuts help ('?', components/ShortcutsHelp.tsx).
 * It documents the keys; the screens implement them. When a screen gains or changes a key, edit that screen's
 * block below in the same change.
 *
 * Each screen owns one contiguous block (its own constant), so tasks working on different screens never edit the
 * same lines: change only your screen's block. A new screen adds its own constant and one line in `SHORTCUTS`.
 * Empty blocks are not shown.
 *
 * `keys` is written for display. Use `MOD` for the platform's confirm/section modifier: it is shown as ⌘ on
 * macOS and Ctrl elsewhere (see `shortcutKeys`).
 */
import { sectionKeyLabel } from './keys'

export type Shortcut = {
  /** The key(s), as shown: "↵", "Shift+↵", "1–4", "MOD+↵". */
  keys: string
  /** What the key does, as a short sentence fragment. */
  label: string
  /** Where it applies: "Everywhere", or a screen named as in the sidebar (or "Card page", "Dispute a mark"). */
  where: string
}

/** Stands for ⌘ (macOS) or Ctrl (elsewhere) in `keys`. */
export const MOD = 'MOD'

/** The cloze gap keys, as the help, the Passage placeholder and every passage editor write them (see `shortcutKeys`). */
export const GAP_NEXT_KEYS = `${MOD}+Shift+C`
export const GAP_SAME_KEYS = `${MOD}+Alt+Shift+C`
/** The system paste key, which also pastes an image into a writing field (components/ImageInsert.tsx). */
export const IMAGE_PASTE_KEYS = `${MOD}+V`

/** One screen's shortcuts, as [keys, label] pairs in display order. */
const block = (where: string, items: [keys: string, label: string][]): Shortcut[] => items.map(([keys, label]) => ({ keys, label, where }))

// The section shortcuts are added by `helpGroups`, from the live sidebar.
const EVERYWHERE = block('Everywhere', [
  ['?', 'Show keyboard shortcuts'],
  ['Esc', 'Close a dialog']
])

const LIBRARY = block('Library', [
  ['↑ ↓ Home End', 'Deck tree: move'],
  ['→ ←', 'Deck tree: expand or collapse · go to a subdeck or the parent'],
  ['↵ or Space', 'Deck tree: open the deck'],
  ['↵', "Card list: open the focused card's page"],
  ['Esc', 'Cancel a deck form, the import panel or Move to…']
])

const CARD_PAGE = block('Card page', [
  ['← / →', 'Tabs: previous / next tab'],
  ['Home / End', 'Tabs: first / last tab'],
  ['↵', 'Edit card: Question goes to the answer · Answer saves'],
  ['Esc', 'Close the move, duplicate or delete panel, or the assistant'],
  [GAP_NEXT_KEYS, 'Cloze card, Edit card: hide the selection as the next gap'],
  [GAP_SAME_KEYS, 'Cloze card, Edit card: hide the selection with the highest gap number so far'],
  ['↵', 'Cloze card, Edit card: Passage goes to Extra · Extra saves'],
  [IMAGE_PASTE_KEYS, 'Edit card or Options: paste an image at the caret (the reference goes into the text)']
])

const WRITE_CARDS = block('Write cards', [
  ['↵', 'Question: go to the answer · Answer: submit the card'],
  ['Shift+↵', 'New line'],
  ['Esc', 'End the writing session and review it'],
  ['↵ or Esc', 'Session review: back to writing'],
  ['Esc', 'Assistant open: close it (the session goes on)'],
  [GAP_NEXT_KEYS, 'Cloze passage: hide the selection as the next gap (c1, c2, …)'],
  [GAP_SAME_KEYS, 'Cloze passage: hide the selection with the highest gap number so far (same card)'],
  ['↵', 'Cloze: Passage goes to Extra · Extra submits the passage'],
  ['↵', 'Tags: submit the card'],
  [IMAGE_PASTE_KEYS, 'Question, Answer, Passage or Extra: paste an image at the caret (the reference goes into the text)']
])

const STUDY = block('Study', [
  ['↵', 'Start session · Submit an answer · Next card'],
  ['Shift+↵', 'New line in an answer'],
  ['1–8', 'Choose a multiple-choice option'],
  ['← →', 'Move between result actions'],
  ['1 2 3 4', 'Rate Again, Hard, Good, Easy (when rating buttons show)'],
  ['← → ↑ ↓', 'Forecast: ← → a day, ↑ ↓ a week · Study history: ← → a week, ↑ ↓ a day'],
  ['Home End', 'Study history: first day shown / today'],
  ['↓', 'Deck picker: open the list'],
  ['↑ ↓ Home End', 'Deck picker list: move'],
  ['Space', 'Deck picker list: add or remove the deck'],
  ['Esc', 'Deck picker list: close'],
  ['Tab', 'Deck picker list: Clear, Select shown, then close and move on'],
  [`${MOD}+Z`, 'Undo the last rating (outside the answer box)']
])

const EXAM = block('Exam', [
  ['↵', 'Start exam · Save the answer · See results'],
  ['Shift+↵', 'New line in an answer'],
  ['1–8', 'Choose a multiple-choice option'],
  ['↑ ↓ Home End', 'Question list: move'],
  ['↵', 'Question list: go to the question'],
  ['Esc', 'Submit confirmation: cancel'],
  ['← →', 'Reviewing a finished exam: previous / next question'],
  ['Esc', 'Reviewing a finished exam: back to the results']
])

const DISPUTE = block('Dispute a mark', [
  [`${MOD}+↵`, 'Confirm the proposed outcome'],
  ['Esc', 'Close the dispute']
])

const SETTINGS = block('Settings', [
  ['← → ↑ ↓', 'Theme or marker bar: choose an option']
])

/** Every shortcut, block by block in display order. */
export const SHORTCUTS: readonly Shortcut[] = [
  ...EVERYWHERE,
  ...LIBRARY,
  ...CARD_PAGE,
  ...WRITE_CARDS,
  ...STUDY,
  ...EXAM,
  ...DISPUTE,
  ...SETTINGS
]

/** `keys` with `MOD` written for the platform. */
export const shortcutKeys = (keys: string, mac: boolean): string => keys.replaceAll(MOD, mac ? '⌘' : 'Ctrl')

export type ShortcutGroup = { where: string; items: { keys: string; label: string }[] }

/**
 * The help sheet's groups, in display order: Everywhere first, starting with one "Go to <section>" entry per
 * sidebar section (`sections` in sidebar order, so its numbers match the sidebar), then each screen in the order
 * its first shortcut appears in `shortcuts`.
 */
export function helpGroups(sections: readonly string[], mac: boolean, shortcuts: readonly Shortcut[] = SHORTCUTS): ShortcutGroup[] {
  const groups: ShortcutGroup[] = [
    { where: 'Everywhere', items: sections.map((s, k) => ({ keys: sectionKeyLabel(k + 1, mac), label: `Go to ${s}` })) }
  ]
  for (const s of shortcuts) {
    let g = groups.find((x) => x.where === s.where)
    if (!g) groups.push((g = { where: s.where, items: [] }))
    g.items.push({ keys: shortcutKeys(s.keys, mac), label: s.label })
  }
  return groups
}
