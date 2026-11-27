# Proposal: cloze, both-ways and tags on Write cards

## Why

Cloze notes, reverse cards and card tags all exist in the engine, but Write cards can only make a single free-text or
multiple-choice card with no tags. A learner writing a batch of cards for one chapter has to tag each card later in
the Library, and can't write a gapped passage or a both-ways card at all without leaving the writing loop.

## What Changes

- The Write cards card type bar gains **Cloze** (Free text | Multiple choice | Cloze). Cloze mode has a Passage
  textarea and an optional Extra field. Ctrl/Cmd+Shift+C wraps the selected text in the next gap number (or inserts
  an empty gap at the caret); Ctrl/Cmd+Alt+Shift+C uses the passage's highest gap number again. A live hint says
  "Makes N card(s)" or names what is wrong with the passage; nothing is saved while the passage is invalid.
- Free text gains an **Also make the reverse card** checkbox. When checked, Submit makes a reverse note with its two
  linked cards. The checkbox stays as set for the next card.
- A **Tags** field (space-separated) applies to every card Write cards makes (free text, both-ways, multiple choice
  and cloze) and stays filled across cards until the user changes it. An invalid tag list shows its problem inline
  and blocks Submit.
- The writing keys extend to the new fields: Enter in Passage goes to Extra, Enter in Extra or Tags submits, Shift+Enter
  adds a new line in Passage and Extra, Esc ends the session. The cloze keys are listed in the shortcuts help.
- `CardService.create`, `createMcq` and `createReverse` (and their IPC channels) take an optional tag list, saved in
  the same transaction as the cards, as `createCloze` already does.
- The keyboard-only e2e walkthrough writes one both-ways card and one cloze card; new Write cards screenshots for
  cloze mode and the reverse toggle, in light and dark.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-authoring`: new requirements for cloze mode, the reverse card toggle and the tags field; "Write cards hints"
  gains the cloze hint.
- `keyboard-navigation`: new requirements for the cloze writing keys and the gap shortcuts; "Write cards Tab order"
  includes the new controls.

## Impact

- `src/renderer/src/screens/Author.tsx` (+ tests), new `src/renderer/src/clozeDraft.ts` (+ tests) for the gap
  shortcut and its text edit, `src/renderer/src/shortcuts.ts` (Write cards block, appended), `styles.css` (own
  section).
- `src/main/services/cards.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts`: optional trailing `tags` argument on three
  create calls (additive; existing callers unchanged).
- `e2e/run.mjs`: walkthrough steps and two screenshots per theme.

## Assumptions

- **"Reuses the last number" means the highest gap number already in the passage** (c1 when it has none), since gaps
  are normally numbered in writing order; "next" is that number plus one.
- **The shortcuts don't clash**: the app keeps Electron's default menu, whose accelerators are Undo/Redo, Cut, Copy,
  Paste, Paste and Match Style, Select All, Reload, Force Reload, Toggle Developer Tools (Ctrl+Shift+I / Alt+Cmd+I),
  zoom, full screen, Minimize, Close, Hide and Quit; none is C with Shift or Alt+Shift. No app key uses them either.
- **Selections are wrapped without their surrounding spaces**: a selection of "mitochondria " wraps "mitochondria" and
  leaves the space outside the gap. An empty selection inserts `{{cN::}}` with the caret inside it.
- **Enter in an empty Extra submits** (Extra is optional), like Enter in an empty option row on a multiple-choice card.
- **Tags apply to multiple-choice cards too**, since the field says it applies to every card written.
- **The mode, the reverse checkbox and the tags survive switching card type**; only Submit clears the card's text.
