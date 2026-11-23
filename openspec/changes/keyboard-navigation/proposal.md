# Proposal

## Why

Writing cards and studying are the two loops you repeat hundreds of times, and both currently need the mouse: Enter in a textarea only inserts a newline, and every result action (Next, That was easy, Dispute, ratings) is click-only. Moving between keyboard and mouse breaks the rhythm. The goal is to do a full writing or study session without touching the mouse, and for it to feel fast.

## What Changes

- **Write cards**: Enter in the Question moves to the Answer; Enter in the Answer submits the card and returns focus to the Question with the deck kept. Shift+Enter inserts a newline. Enter does nothing while the current field is empty. Esc ends the writing session; Enter or Esc on the session review returns to writing.
- **Study start / end**: Enter starts the session from the deck screen; Enter on the "session complete" screen goes back.
- **Study answer**: Enter submits the answer; Shift+Enter inserts a newline.
- **Study result**: result actions form one row. ← / → move between them, Enter activates the focused one. Next is focused by default whenever it is available.
- **Ratings**: 1–4 rate Again / Hard / Good / Easy wherever rating buttons are shown. When no rating has been applied yet (unsure verdict, manual marking, marker error), there is no default action: Enter does nothing until a rating or another action is focused.
- **Double-Enter guard**: Enter is ignored for a short period (about 300 ms) after a result appears, and auto-repeated (held) key presses never trigger actions, so feedback can't be skipped by accident.
- **Dispute screen**: focus starts in the reply box, ⌘/Ctrl+Enter confirms the proposed outcome, Esc closes and returns to the study result with Next focused. "Save anyway" stays mouse-only on purpose.
- **Everywhere**: key presses that are part of IME composition never trigger actions; buttons show their key hint; the focused button has a clearly visible focus ring.

## Capabilities

### New Capabilities
- `keyboard-navigation`: Keyboard-only operation of the card writing, study, and dispute flows: which keys do what on each screen, default focus, guards against accidental activation, and visible key hints.

### Modified Capabilities
<!-- None. Existing requirements in card-authoring, review-scheduling and grade-appeals keep their behavior; this change adds the keyboard layer on top. -->

## Impact

- Renderer only: `src/renderer/src/screens/Author.tsx`, `Study.tsx`, `Appeal.tsx`, `src/renderer/src/styles.css`, plus a small shared keyboard helper under `src/renderer/src/`.
- `DeckPicker` must keep its own Esc / Enter handling and stop those presses from reaching screen-level shortcuts.
- No IPC, database, or main-process changes. No new dependencies.
