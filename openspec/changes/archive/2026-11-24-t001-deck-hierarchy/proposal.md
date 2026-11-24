# Proposal

## Why

Decks are a flat list, so users with many related decks (for example "Solar System" and "Exoplanets", each with a "Planets" deck) can neither group them nor reuse a natural name in two places. Nested decks (R-001) need a parent link, sibling-scoped names, a safe move operation and counts that roll up subdecks before any UI can be built on them.

## What Changes

- Migration 5 adds a nullable `decks.parent_id` referencing `decks`, and replaces the global unique name index with one scoped to the parent: `(coalesce(parent_id,''), lower(trim(name)))`. Existing decks become top-level, unchanged.
- Deck names are unique among siblings only. The clash message names the parent: "A deck named “Planets” already exists in Solar System". Top-level clashes keep the existing message.
- A deck can be created under a parent, and moved under another deck or to the top level. Moving a deck into itself or into one of its subdecks is refused with a readable error and changes nothing. A move whose name clashes with a sibling in the target is refused.
- Repo helpers: `descendants(deckIds)` (the decks plus all their subdecks), `deckPath(deckId)` rendering "A / B", and `deckStats` counts that include every subdeck's cards and due cards.
- Deleting a deck that still has subdecks is refused with a readable message (the parent link has no cascade).
- IPC: `decks:create` takes an optional parent id; new `decks:move` channel.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: deck names become unique per parent; adds nested decks, deck paths, moving decks, roll-up counts, upgrade behaviour and refusing to delete a deck that has subdecks.

## Impact

- `src/main/db/migrations.ts` (migration 5), `src/main/db/repo.ts` (deck methods), `src/main/ipc.ts`, `src/shared/ipc.ts`, `src/shared/types.ts` (`Deck.parent_id`).
- Tests in `src/main/db/decks.test.ts`.
- Renderer: only `DeckPicker` passes an explicit `null` parent to `decks:create` (IPC tuples are length-checked, as with `decks:delete`). No other UI changes; the existing UI keeps working with top-level decks.

## Assumptions

- The long "Delete a deck" and "Searchable deck picker" requirements were split directly in `openspec/specs/deck-management/spec.md` (a separate, meaning-preserving commit) because the task requires the main spec itself to pass `openspec validate --strict` before this change is archived.
- `descendants(deckIds)` returns the given decks themselves plus all their subdecks, deduplicated, since every caller (study, stats) wants the deck and everything below it.
- The clash message names the parent by its full path (e.g. "in Space / Solar System"); for a top-level parent this is just its name, as in the acceptance example.
- `deckStats` reports rolled-up counts only (own cards plus all subdecks); a per-deck "own only" count is not needed yet.
- Deleting a deck with subdecks is refused rather than cascading or re-parenting; a later task can define richer behaviour.
- CSV import still matches deck names against all decks; making import hierarchy-aware is out of scope.
