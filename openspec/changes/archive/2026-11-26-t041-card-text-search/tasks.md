# Tasks

## 1. Main process

- [x] 1.1 Add `CardSearchHit`/`CardSearchResults` types and `Repo.searchCards(query, { includeArchived, limit })` using escaped LIKE over question, answer and MCQ options with the archived filter and a total count; verify with repo tests (question/answer/option matches, case, `%`/`_`/`\` literal, archived filtering, limit + more)
- [x] 1.2 Add `CardService.search` (trims, empty query returns nothing, limit 50) and the `cards:search` IPC channel in `src/shared/ipc.ts` and `src/main/ipc.ts`; verify with service/handler tests

## 2. Renderer

- [x] 2.1 Add pure helpers `groupCardHits` and `textSnippet` in `deckNav.ts`; verify with `deckNav.test.ts`
- [x] 2.2 Add the debounced `useCardSearch` hook and the grouped card results (highlighted snippets, Answer/Option notes, "more" count) to `DeckNav.tsx`, and wire query, Show archived, cards version and opening a card in `Library.tsx`; verify with a jsdom component test (grouped results, archived flag sent, opening a card)

## 3. Checks

- [x] 3.1 Run `npm test`, `npm run typecheck` and `npm run lint` and fix any failures
