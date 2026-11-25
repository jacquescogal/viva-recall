# Tasks

## 1. Search logic

- [x] 1.1 Add `searchRows`, `moveHighlight`, `enterTarget` and `nameHighlight` to `src/renderer/src/deckNav.ts`; verify with new cases in `deckNav.test.ts` covering each scenario of "Search decks in the panel" (`npm test`)

## 2. Panel UI

- [x] 2.1 Add the labelled search box, keyboard handling (Down/Up/Enter/Escape), highlighted results and the "No decks match" message to `DeckNav.tsx`, with styles in `styles.css`; verify with `npm run typecheck`
- [x] 2.2 Wire the query in `Library.tsx` so search rows replace `navRows` while it is non-blank, without touching `expanded`; verify with `npm run typecheck` and `npm test`
