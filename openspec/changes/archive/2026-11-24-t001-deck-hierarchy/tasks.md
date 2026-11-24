# Tasks

## 1. Schema

- [x] 1.1 Add migration 5 (`deck_hierarchy`): `decks.parent_id` and the per-parent unique index replacing `decks_name_unique`; verify with a test that upgrades a migration-4 database and finds every deck top-level with names and cards unchanged

## 2. Repository

- [x] 2.1 Add `parent_id` to the shared `Deck` type and make `createDeck(name, parentId?)` and `renameDeck` check names among siblings, naming the parent's path in the clash message; verify with tests for same name under different parents and the " planets " clash
- [x] 2.2 Add `descendants(deckIds)` and `deckPath(deckId)`; verify with tests on a three-level tree
- [x] 2.3 Add `moveDeck(deckId, parentId | null)` rejecting self, descendants, unknown parents and sibling name clashes without changing anything; verify with tests for A > B > C and a clash
- [x] 2.4 Make `deckStats` roll up subdeck cards and due counts, and refuse `deleteDeck` on a deck with subdecks; verify with tests

## 3. IPC

- [x] 3.1 Accept an optional parent id on `decks:create` and add `decks:move`; verify with a schema test and `npm run typecheck`

## 4. Integration

- [x] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate t001-deck-hierarchy --strict` plus `openspec validate deck-management --type spec --strict`; all pass
