## 1. Snippets

- [x] 1.1 Rework `textSnippet` (deckNav.ts): start at the text's beginning when the match ends within the two-line budget, else a word-aligned ~40-character lead; keep emoji-safe cuts
- [x] 1.2 Update `textSnippet` unit tests (deckNav.test.ts) for whole short text, early start, long lead and emoji cuts
- [x] 1.3 Clamp card result lines to two lines in styles.css (deck-nav block)

## 2. Empty state

- [x] 2.1 DeckNav shows "No matches" only when no deck matches and the card search answered with none
- [x] 2.2 Library component tests: no message when only cards match, "No matches" when nothing does; update snippet expectations

## 3. End-to-end

- [x] 3.1 e2e card-search check: each mark inside its two-line box and the panel's visible width; no "No decks match"/"No matches" while cards match
- [x] 3.2 Run npm test, typecheck, lint and npm run e2e; inspect the light/dark library-card-search screenshots
