# Design

## Context

`buildPlan` (pure, `src/main/import/plan.ts`) resolves each row's deck by looking up `deckKey(name)` across all decks, ignoring parents, and records new decks by flat name. `CardService.import` re-plans inside its transaction and creates each missing deck top-level. Export writes `deck.name`. Migration 5 added `decks.parent_id` with a unique index on `(coalesce(parent_id,''), lower(trim(name)))`; migration 7 (`decks.state`) and 8 (exams) may or may not have run before 9.

## Goals / Non-Goals

**Goals:** path-aware resolution shared by MCQ and free-text rows; a migration that is safe on any schema from migration 5 on.

**Non-Goals:** renderer changes (the panel already prints `newDecks` and `deckName` strings); changing how the deck picker creates decks.

## Decisions

- **Plan shape.** `ExistingCards.decks` gains optional `parent_id`. Each `PlannedCard` keeps `deckId` (an existing deck) or, when new levels are needed, `newDeck: { parentId, names }`: the deepest existing ancestor (null for top level) and the level names still to create. `deckName` is the full " / " path for display. The duplicate key for a new target is the parent id plus the lower-cased level keys, so `Biology::Cells` and `biology :: cells` collapse. `newDecks` lists every new level's path once, in first-seen order (parents always before children).
  - Alternative: return a separate deck-creation list in the plan. Rejected: the per-card form keeps the service loop simple and is re-derived in the transaction anyway.
- **Service.** `import` walks `newDeck.names`, creating each level under the previous one with `repo.createDeck(name, parentId)`, memoised by the same key prefix, so each level is created once per import.
- **Export.** A `deckPathMap(decks, sep)` helper in `plan.ts` builds id → path with a cycle guard; export uses it with `::`, the planner with " / ".
- **Migration 9 (`nested_anki_decks`, `run`).** Pure SQL over `decks(id, name, created_at, parent_id)` only, so it works without migration 7/8/10. For each deck whose name contains `::` (oldest first, skipping ones already merged away): split into trimmed non-empty levels; resolve all but the last from the deck's own parent, inserting missing levels (`INSERT … (id, name, created_at, parent_id)`, so `state` takes its default when present); then if a sibling with the last level's key exists, merge into it, else `UPDATE decks SET name, parent_id` in place (keeping id, state and subdecks).
  - Merge(src, dst): `UPDATE cards SET deck_id = dst WHERE deck_id = src` (nothing else on the card changes); repoint other tables with a foreign key to `decks` (discovered with `PRAGMA foreign_key_list`, `UPDATE OR IGNORE` then delete leftovers that would duplicate); each subdeck of src either merges recursively into dst's same-key subdeck or is re-parented to dst; then delete src.
  - Alternative: always create a new deck and move cards. Rejected: loses the flat deck's state and id for no gain.

## Risks / Trade-offs

- [A deck named with `::` by hand later re-imports split] → documented as an assumption; the app has no other use for `::`.
- [Merging drops the flat deck's own state] → the existing nested deck's state wins; the flat deck's cards are still all kept.
- [Settings storing a merged deck's id (e.g. a remembered selection)] → they fall back as for any deleted deck.

## Migration Plan

Migration 9 runs once in the runner's transaction with foreign keys off; on any error the whole migration rolls back and the app keeps the old schema state.
