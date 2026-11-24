# Proposal

## Why

Since nested decks (T-001), deleting a deck that has subdecks is refused, and Manage decks only explains that the subdecks must be moved or deleted first. The seeded "Solar System" deck (T-017) has subdecks, so users can't remove it in one step. R-001 needs deleting a parent deck to work in one action.

## What Changes

- Deleting a deck with subdecks offers the same two choices as today for its own cards:
  - **Move cards**: the deck's own cards move to another deck the user picks (not the deck or any of its subdecks), its direct subdecks move up to the deleted deck's parent (or the top level), keeping their own subdecks and cards, and the deck is deleted. A moved subdeck whose name clashes with a deck already under the new parent is renamed "Name (2)", "Name (3)", …
  - **Delete cards**: after the user types the deck's name, the deck, every subdeck at every depth and all their cards (with history) are deleted.
- Everything happens in one transaction; a failure changes nothing.
- A deck with subdecks but no cards of its own still gets the choice; with Move no target deck is needed.
- The Manage decks delete dialog replaces the "move or delete its subdecks first" notice: it says how many subdecks are affected and that they move up a level or are deleted depending on the choice.
- `seed.test.ts` deletes the seeded "Solar System" root in one call to the real deletion path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: deleting a deck with subdecks becomes possible (move subdecks up or delete the subtree); the Manage decks refusal is replaced by the delete dialog with a subdeck count; "empty deck" now means no cards and no subdecks.

## Impact

- `src/main/db/repo.ts` (`deleteDeck`, `DeckDeleteMode`), `src/shared/ipc.ts` (`decks:delete` move target optional), `src/shared/deckTree.ts` (small pure helper for the dialog text, tested in `deckTree.test.ts`), `src/shared/ipc.test.ts`, `src/renderer/src/screens/Library.tsx`.
- Tests: `src/main/db/decks.test.ts`, `src/main/templates/seed.test.ts`.
- No schema migration: `parent_id` keeps no `ON DELETE`; the repo reparents or deletes children explicitly.

## Assumptions

- The Move-cards target must be outside the subtree being deleted (the deck and all its subdecks), as the orchestrator brief requires, even though subdecks survive a Move.
- With Move, only direct subdecks change parent; deeper decks stay under their own parents, so their paths shorten by one level.
- A clash check while moving subdecks up ignores the deck being deleted (a subdeck "A" of top-level "A" keeps the name "A" once its parent is gone). Clashes are resolved in subdeck name order, so the first one alphabetically gets "(2)".
- A deck with subdecks and no cards anywhere in its subtree still shows the Move / Delete choice; Delete still asks for the typed name (one rule, no special case).
- `decks:delete` with `{ mode: 'move' }` and no `to` is accepted only when the deck has no cards of its own.
