# Proposal

## Why

Decks can now be nested (T-001), but every deck picker and the Manage decks panel still show a flat, name-only list. Two decks called "Planets" look identical, users can't see where a deck lives, and there is no way in the UI to create a subdeck or move a deck. R-001 needs the hierarchy to be visible and editable.

## What Changes

- New pure shared helper (`src/shared/deckTree.ts`) that turns the `Deck[]` from `decks:list` into tree order with depth and full " / " paths, and matches a search against a deck's name or full path. The renderer uses it instead of asking the main process for paths per deck. Unit-tested.
- Deck picker: with no search text it shows an indented tree (parents before their subdecks, siblings by name). With search text it lists matching decks flat, each labelled with its full path; "a / b" and "b" both find "A / B". Chips and the single-select label show the full path. Arrow keys move through the rows in display order and Enter chooses the highlighted one, as before.
- Deck picker "Create deck “…”" still creates a top-level deck; it is hidden only when the text matches an existing top-level deck's name or any deck's full path.
- Deck picker gains an optional "Top level" row (single-select), used by the Manage decks move action.
- Manage decks: decks are listed as an indented tree with rolled-up card and due counts. Each deck gains "New subdeck" (create a named deck under it) and "Move to…" (choose another deck or "Top level"; the deck itself and its subdecks are not offered). Deleting a deck that has subdecks shows a readable explanation instead of the cards dialog.
- The Library card table's deck column shows the deck's full path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: the picker shows a tree, labels decks by path and searches by path; picker creation targets the top level; Manage decks shows the tree and adds New subdeck, Move to… and a readable refusal when deleting a deck with subdecks.

## Impact

- `src/shared/deckTree.ts` (+ `deckTree.test.ts`), `src/renderer/src/components/DeckPicker.tsx`, `src/renderer/src/screens/Library.tsx`, `src/renderer/src/styles.css`.
- No IPC, database or main-process changes: `decks:list`, `decks:create(name, parentId)`, `decks:move` and rolled-up `decks:stats` from T-001 are enough. `src/renderer/src/api.ts` needs no change.
- Every screen using `DeckPicker` (Study, Write cards, Import, Library, delete-and-move) gets the tree automatically.

## Assumptions

- While the search box is empty the picker shows the indented tree; once the user types, it shows a flat list of matches labelled with full paths (an indented tree with gaps would hide why a row matched). Matching is case-insensitive substring: on the deck's own name, or on its full path when the text contains "/" (so "bio" keeps listing only decks named like "bio", as the existing "Filter by name" scenario says, rather than every subdeck of "Biology"). Spaces around "/" are normalised so "a/b" also matches "A / B".
- The picker's create option is hidden when the typed text equals a top-level deck name or any deck's full path (case-insensitive). Typing a name that only exists as a subdeck (e.g. "Planets" under "Solar System") still offers creating a top-level "Planets", which the sibling-scoped name rule allows.
- Own-only card counts are not needed: delete is only possible for decks without subdecks, where the rolled-up count equals the own count, so `decks:stats` is unchanged.
- "Move to…" is a small inline form with a single-select deck picker (offering "Top level") and a Move button; the current location is preselected and the Move button stays disabled until a different target is chosen.
- Showing the full path in the Library card table's Deck column is included because two subdecks with the same name would otherwise be indistinguishable there.
