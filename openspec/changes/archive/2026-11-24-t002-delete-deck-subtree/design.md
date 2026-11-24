# Design

## Context

`decks.parent_id` references `decks(id)` with no `ON DELETE` and `foreign_keys = ON`, so a parent can't be deleted while children point at it. Sibling names are unique via `decks_name_unique_in_parent` on `(coalesce(parent_id, ''), lower(trim(name)))`. `cards.deck_id` cascades, but card history tables don't, which is why `deleteCard` deletes history explicitly.

## Decisions

- **One `deleteDeck` in `Repo`, inside `tx`.** Both paths run in the existing transaction helper; any throw rolls back. No new IPC channel: `decks:delete` keeps its shape, with `to` optional for `move` (needed only when the deck has cards of its own).
- **Move: lift direct children.** Before reparenting, the deleted deck is renamed to its own id (unique, never a user name) so a child with the same name as its parent can take that name under the grandparent without tripping the unique index. Each child gets a free name under the new parent: its own if free, else `Name (2)`, `(3)`, …, checked against the live table so earlier lifted children count. Then the deck row is deleted.
  - Alternative: drop and recreate the index during the operation — rejected, too heavy for a repo method.
- **Delete: post-order over the subtree.** `descendants([id])` gives the subtree; every card in it goes through `deleteCard` (history in dependency order), then decks are deleted deepest first so no row ever points at a missing parent. Depth is computed with a recursive CTE.
- **Move target check** uses `descendants([id])` so the target can't be the deck or any subdeck.
- **Dialog text** comes from a pure helper in `src/shared/deckTree.ts` so it can be unit-tested in node (the renderer has no component tests). Manage decks computes the deck's own card count as its rolled-up count minus its direct children's rolled-up counts.

## Risks / Trade-offs

- [Renaming the deck to its id briefly] → only visible inside the transaction; rolled back on failure, gone on success.
- [Large subtrees delete card by card] → same cost as deleting a big flat deck today; acceptable for desktop sizes.
