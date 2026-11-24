# Tasks

## 1. Repository

- [x] 1.1 Add `Repo.moveCards(cardIds, deckId)` (one transaction, fails on missing deck or card) and verify with move tests in `src/main/db/decks.test.ts`
- [x] 1.2 Add `Repo.duplicateCard(cardId, deckId)` copying card columns, the active check set as version 1 and bank entries, and verify with duplicate tests in `src/main/db/decks.test.ts`

## 2. Service and IPC

- [x] 2.1 Add `CardService.move` and `CardService.duplicate` (fresh schedule due now, re-queue queued/generating copies, change broadcast) and verify with service tests in `src/main/db/decks.test.ts`
- [x] 2.2 Add `cards:move` and `cards:duplicate` channels and handlers, and verify with schema tests in `src/shared/ipc.test.ts` and `npm run typecheck`

## 3. Verification

- [x] 3.1 Run `openspec validate t010-move-duplicate-cards --strict`, `npm test` and `npm run typecheck` and verify all pass
