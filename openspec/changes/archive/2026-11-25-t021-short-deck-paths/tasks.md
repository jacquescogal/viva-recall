# Tasks

## 1. Helper

- [x] 1.1 Add `shortPath(path, levels = 3)` to `src/shared/deckTree.ts` and use it for `deckOptions` search labels; unit tests in `deckTree.test.ts` cover deep, 3-level, short paths and full-path matching (`npm test`)

## 2. Display sites

- [x] 2.1 DeckPicker button, chips and search rows show the short path with the full path as `title` (typecheck)
- [x] 2.2 Library deck column and Manage decks texts/badges show the short path with full-path tooltip; `movedMessage`, `archivedNote` and `badgeText` shorten, with unit tests (`npm test`)
- [x] 2.3 CardDetail deck badge and StudyStats forecast rows show the short path with full-path tooltip (typecheck)
- [x] 2.4 Exam results decks use a shortened `deckLabel` with a full-path `deckTitle` tooltip; unit test in `exam.test.ts` (`npm test`)

## 3. Verify

- [x] 3.1 `openspec validate t021-short-deck-paths --strict`, `npm test` and `npm run typecheck` pass
