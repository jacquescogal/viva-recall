# Proposal

## Why

Decks can now be nested (R-001), but CSV and Anki import still keep an Anki path such as `Biology::Cells` whole as one flat deck name, and export writes only a deck's own name. Anki users therefore get a flat list of `A::B` decks instead of their deck tree, nested decks lose their place on a round trip, and databases that already imported Anki files hold flat `A::B` decks.

## What Changes

- Import splits a deck value on `::` into levels. Each level is matched among the previous level's subdecks (top-level decks for the first) by the per-parent name rule (trimmed, case-insensitive), and missing levels are created. Archived decks are matched too, as for flat names.
- The preview lists each deck to be created by its full path (`Biology`, `Biology / Cells`), parents first. Sample cards show their target deck's full path.
- CSV export writes the deck column as the `::` path from the top-level deck down (`Biology::Cells`).
- Migration 9 converts existing decks whose names contain `::` into nested decks. A deck whose nested place is free is moved there and renamed to its last level (keeping its id, state, subdecks and cards). When a deck already exists there, the flat deck's cards and subdecks are merged into it and the flat deck is removed. Card history is untouched; only the cards' deck changes.
- Fix the "Import and generate" scenario wording to say "283 free-text cards".

## Capabilities

### New Capabilities
<!-- None. -->

### Modified Capabilities
- `card-import-export`: deck resolution maps `::` paths to nested decks; the preview lists new decks by path; CSV export writes `::` paths; new requirement converting existing flat `::` decks on upgrade; "Import and generate" scenario wording.

## Impact

- `src/main/import/plan.ts` (path resolution, new-deck paths), `src/main/import/csv.ts` (doc only; deck cell already a string).
- `src/main/services/cards.ts` (creates missing levels inside the import transaction; export writes `::` paths).
- `src/main/db/migrations.ts` (migration 9 `nested_anki_decks`).
- Tests: `plan.test.ts`, `cardImport.test.ts`, a new `src/main/db/ankiDecks.test.ts` for the migration.

## Assumptions

- Levels are trimmed and empty levels are dropped (`A:: ::B` is `A::B`); a value with no non-empty level counts as blank and uses the fallback deck.
- `::` always means a level separator on import. A deck whose own name contains `::` (only possible if created by hand after the upgrade) is exported with that `::` inside and would re-import split.
- Preview paths use the " / " path separator the rest of the app uses for deck paths; existing ancestors are included in the path (`Biology / Cells` even when Biology exists).
- In migration 9, a flat deck is resolved relative to its own parent (a top-level `A::B` goes under top-level `A`). Intermediate levels it creates are active, with the flat deck's creation time. When merging, the existing nested deck keeps its own name and state; subdecks of the flat deck move under it, merging recursively into same-named subdecks. Other tables that reference decks by foreign key (e.g. exams, if present) are repointed to the surviving deck.
- Migration 9 does not touch cards' `updated_at`, so card rows change only in `deck_id`.
- The migration requirement lives in `card-import-export` (the task's capability). The deck-management "Upgrade keeps decks top-level" requirement describes the nested-decks upgrade itself and is left unchanged.
