## Why

Review of t040-cards-from-notes found three rough edges: Discard all throws away up to 20 possibly edited drafts with one click and no way back; with no deck chosen, "Choose a deck" repeats on every draft; and the prompt does not say that wrong options are the one part of a multiple-choice draft that need not come from the notes.

## What Changes

- After Discard all, the list area shows "Discarded N · Undo". Undo restores the drafts exactly, edits included. The offer goes away on the next action (Generate, editing the notes or changing the type).
- "Choose a deck" shows once, next to Keep all, instead of on each draft. Each draft shows only its own reasons. Keep stays disabled without a deck.
- The prompt's Grounding section says wrong options may be plausible but false, while the question and correct answer must come from the notes.
- The live test runs once per type (Free text, Multiple choice, Mix) with checks for each kind.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `card-authoring`: adds showing the missing-deck reason once for drafts, and Undo for Discard all.

## Impact

- `src/renderer/src/components/NotesDrafts.tsx` and its tests.
- `src/main/prompts/notesCards.ts` (one line) and `src/main/services/notesCards.live.test.ts`.

## Assumptions

- Undo lasts until the next action rather than for a timed few seconds: it is predictable, needs no timer and cannot vanish while the user reaches for it. Undo applies to Discard all only; a single Discard removes one draft and has no Undo.
- The "n not kept" summary is left out, as asked.
