# Tasks

## 1. Pure logic

- [ ] 1.1 Add `src/renderer/src/deckNav.ts` (visible rows, expand/collapse, expand-to, subtree counts, common ancestor, current-deck fallback) and verify with `deckNav.test.ts` covering the A(B), C scenarios
- [ ] 1.2 Change `LibraryFilters` to a single `deckId` (null = All decks) in `libraryFilter.ts` / `librarySelection.ts` and verify `libraryFilter.test.ts` and `librarySelection.test.ts` pass

## 2. UI

- [ ] 2.1 Add `components/DeckNav.tsx` (All decks root, tree rows, expand toggles, counts, state badges) and verify `npm run typecheck`
- [ ] 2.2 Rework `Library.tsx` into the panel + content pane layout, removing the toolbar deck picker, wiring selection, Show archived fallback and import-to-common-ancestor; verify typecheck and tests
- [ ] 2.3 Keep the current deck and expanded decks in `App.tsx` and add `.library` / `.deck-nav` styles with tokens only; verify typecheck

## 3. Verification

- [ ] 3.1 Run `openspec validate t022-deck-nav-panel --strict`, `openspec validate --specs --strict`, `npm test` and `npm run typecheck`
