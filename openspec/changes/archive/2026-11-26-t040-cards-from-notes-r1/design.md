## Context

`NotesDrafts` holds the draft list in component state; Discard all replaced it with an empty list. Per-draft errors included "Choose a deck" when no deck was chosen.

## Decisions

- **Undo snapshot**: Discard all stores the removed items (edited text included) in an `undone` state and empties the list. The list area then shows "Discarded N · Undo"; Undo puts the snapshot back in front of any current drafts and clears it. Generate, editing the notes and changing the type clear the snapshot. While it shows, the list is empty, so these are the only other actions.
- **Deck message**: per-draft errors come from `noteDraftErrors` only. The list header shows "Choose a deck" beside Keep all when `deckId` is null; Keep and Keep all stay disabled.
- **Prompt**: one Grounding line, "Wrong options for multiple-choice cards may be plausible but false; the question and the correct answer must come from the notes." The prompt version is bumped.
- **Live test**: `it.each` over `free`, `mcq`, `mix` with per-kind checks, gated as before.

## Risks / Trade-offs

- An Undo that lasts until the next action can stay on screen for a long time. That is harmless: it only restores drafts that were never saved.
