# Proposal

## Why

The user wants the whole app to work with only the keyboard. On Write cards, keeping or discarding a draft made
from notes removes the focused button, so focus falls to the page body and the next Tab starts again at the top.
Removing a multiple-choice option row does the same, and Generate disables the rows and itself while it runs, so
focus is lost there too. The question rework chat opened from "Fix with assistant" can't return focus to that
button on close, because the button disables itself while the chat is open.

## What Changes

- From notes: after Keep or Discard on a draft, focus moves to the next draft's first control (the previous draft
  when the last one went, Generate when none are left). Discard all puts focus on Undo, Undo on the first restored
  draft, Keep all on Generate (or back on Keep all when some drafts stayed). A draft that couldn't be kept keeps
  focus on its Keep.
- Option rows: after removing a row, focus goes to the row now in its place (the previous row when the last was
  removed), and nothing else changes. When Generate finishes, focus goes to the first row it filled (to "Fix with
  assistant" or Generate when it failed), if focus was lost or still on Generate.
- Write cards passes the "Fix with assistant" button it captured at click time to the rework chat, so closing the
  chat with Esc or Close returns focus there. Esc with the chat open closes only the chat; the session goes on.
- The shortcuts help's Write cards group gains the Esc-closes-the-assistant row.
- Tests: the Tab order of the Write and From notes forms, each segmented bar one stop.

## Capabilities

### New Capabilities

### Modified Capabilities
- `keyboard-navigation`: Write cards focus after draft review, option row removal and Generate, rework chat focus
  return, and Tab order.
- `card-authoring`: removing a Write cards option row removes only that row.

## Impact

- `src/renderer/src/components/NotesDrafts.tsx`, `src/renderer/src/components/McqOptionsEditor.tsx` (shared with
  the card page's Options tab, which gets the same row focus), `src/renderer/src/screens/Author.tsx`,
  the WRITE_CARDS block of `src/renderer/src/shortcuts.ts`, and their tests.
- `Repair.tsx` and `DeckPicker.tsx` are not changed.

## Assumptions

- "Row 2" in the acceptance criteria is the second row of the list (the first wrong option); "the new row 2" is the
  row that moves into that position, and focus lands in its text field (Tab then reaches its Remove).
- A draft's "first control" is its Question field.
- Focus is only moved after a draft action or a generation when it is on nothing in particular or still on the
  control that was pressed, so a user who has moved on is not pulled back.
- The "correct-option choice" in the task is the Answer row: the editor marks the top row correct, it has no
  separate control.
- The Write cards "Fix with assistant" button keeps disabling itself while the chat is open (as before); the opener
  is passed explicitly instead.
