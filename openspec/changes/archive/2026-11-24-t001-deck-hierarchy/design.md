# Design

## Context

Decks live in one SQLite table with a global unique index `decks_name_unique` on `lower(trim(name))` (migration 3). `Repo` checks names before writing and maps `SQLITE_CONSTRAINT_UNIQUE` to `DeckNameTaken`. `deckStats` counts per deck with correlated subqueries. Migrations are append-only; id 5 is reserved for this change.

## Goals / Non-Goals

**Goals:** schema, repo and IPC support for a deck tree, as specified in the delta spec.

**Non-Goals:** renderer UI for nesting (tree view, move dialog, picker paths), hierarchy-aware CSV import, studying a parent deck's subdecks automatically.

## Decisions

- **Adjacency list (`parent_id`) over a closure table or materialised path.** Deck counts are small (tens to hundreds), so recursive CTEs are cheap, and a single column keeps moves to one `UPDATE`. A path column would need rewriting for every descendant on rename/move.
- **Index `(coalesce(parent_id,''), lower(trim(name)))`.** SQLite treats NULLs as distinct in unique indexes, so top-level decks would never clash without the `coalesce`. Deck ids are UUIDs, never `''`.
- **Migration 5 uses `ALTER TABLE ... ADD COLUMN parent_id TEXT REFERENCES decks(id)`**, allowed because the default is NULL; every existing row becomes top-level. Then `DROP INDEX decks_name_unique` and create `decks_name_unique_in_parent`. No data rewrite is needed because the old index is stricter than the new one.
- **No `ON DELETE` action on `parent_id`.** Cascading would silently delete subdecks with their cards; `SET NULL` could break sibling uniqueness at the top level. `deleteDeck` refuses a deck with children instead.
- **Cycle check in the repo**, inside the move transaction: the target parent must not be in `descendants([deckId])` (which includes the deck itself). Error text: "Can’t move a deck inside itself or one of its subdecks".
- **Clash message** is built from the parent's `deckPath`: `A deck named “X” already exists in <path>`; top-level keeps the old message so existing behaviour is unchanged.
- **`deckStats`** uses one recursive CTE mapping each deck to itself and all its descendants, then sums cards and due cards per ancestor.
- **IPC**: `decks:create` gains an optional nullable parent id (renderer callers passing one argument keep working); `decks:move` takes `(deckId, parentId | null)` and broadcasts the cards-changed event like other deck writes.

## Risks / Trade-offs

- [A corrupt cycle in `parent_id` would make recursive CTEs loop] → the CTEs use `UNION` (not `UNION ALL`), which terminates on revisits; moves are the only writer of `parent_id` and reject cycles.
- [Parallel tasks also edit repo/ipc/types] → edits are additive and localised to the deck sections.

## Migration Plan

Migration 5 runs once on startup in its own transaction. Rollback is not supported (as for earlier migrations); the old index is recreated only by restoring a backup.
