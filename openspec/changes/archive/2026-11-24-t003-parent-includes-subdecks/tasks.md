# Tasks

## 1. Study

- [x] 1.1 Expand deck ids with `repo.descendants` in `StudyService.due` (due now and study ahead); verify with tests in `study.test.ts` for A > B queuing all 5 cards in due order, study ahead, and A+B selected

## 2. Stats

- [x] 2.1 Expand deck ids in `StudyStatsService.stats`, `forecast` and `dueNext`; verify with tests in `studyStats.test.ts` that counted reviews, retention, forecast and due-next for A include B's cards

## 3. Library

- [x] 3.1 Make `filterCards` take the deck list and expand selected decks with `descendantIds`; pass decks from `Library.tsx`; verify with tests in `libraryFilter.test.ts`

## 4. Integration

- [x] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate t003-parent-includes-subdecks --strict`; all pass
