# Tasks

## 1. Import

- [x] 1.1 Resolve `::` deck paths level by level in `buildPlan` (per-parent matching, new-level paths in `newDecks`, path `deckName`) and verify with new `plan.test.ts` cases
- [x] 1.2 Create missing levels nested in `CardService.import` and verify with `cardImport.test.ts` (no decks, existing parent, archived parent)

## 2. Export

- [x] 2.1 Write the `::` deck path in `CardService.exportCsv` and verify with an export and nested round-trip test in `cardImport.test.ts`

## 3. Migration

- [x] 3.1 Add migration 9 converting flat `::` decks (move in place, merge, subdecks, deep paths) and verify with `src/main/db/ankiDecks.test.ts`, including running it without migrations 7, 8 and 10

## 4. Checks

- [x] 4.1 Run `openspec validate --strict`, `npm test` and `npm run typecheck`, and verify all pass
