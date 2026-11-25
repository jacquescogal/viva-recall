# Proposal

## Why

Decks can nest to any depth, so a deep deck's full path ("Science / Biology / Cells / Organelles / Mitochondria") overflows picker buttons, chips, Library rows and flash messages. Showing only the last three levels keeps labels readable while the full path stays one hover away.

## What Changes

- A shared, pure helper shortens a " / " deck path deeper than 3 levels to "… / " followed by its last 3 levels; paths of 3 levels or fewer are unchanged.
- Every place that displays a deck path uses the shortened form: deck picker button, chips and search rows; Library deck column; Manage decks texts (state badge "from …", subdeck/move/delete prompts); card page deck badge; forecast breakdown rows; exam results decks; and the moved/imported/archived flash messages.
- Where the path is shown in an element, the full path is available as its tooltip (`title`) and accessible name where one is set. Flash messages show only the shortened path.
- Nesting depth stays unlimited, and picker search still matches the full path.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-management`: new requirement "Long deck paths shortened"; "Decks shown by full path" and "Forecast breakdown shows deck paths" now show shortened paths with a full-path tooltip.
- `library`: "Move selected cards" flash and "Deck filter includes subdecks" rows use the shortened path.

## Impact

- `src/shared/deckTree.ts` (new `shortPath` helper) and its tests.
- Renderer: `DeckPicker.tsx`, `Library.tsx`, `CardDetail.tsx`, `StudyStats.tsx`, `ExamResults.tsx`, `exam.ts`, `deckStates.ts`, `librarySelection.ts`.
- No data, IPC or main-process changes.

## Assumptions

- The card page's "full path" wording in the `card-authoring` spec is left as is (that capability is outside this task); the general deck-management requirement "Long deck paths shortened" governs how any displayed path is shortened, including on the card page.
- Exam results deck names are the deck paths stored with the exam; they are shortened the same way, with the full list as a tooltip.
- Inside Manage decks, prompts that quote a deck ("Move “…” to", "Delete the empty deck “…”?") use the shortened path; their aria-labels keep the full path.
- The ellipsis is the single character "…" (U+2026), joined with the normal " / " separator.
