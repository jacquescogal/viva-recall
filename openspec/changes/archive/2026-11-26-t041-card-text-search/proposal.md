# Proposal

## Why

Finding a card means knowing which deck it is in: the deck navigation panel's search box only matches deck names, and the content pane's keyword search only narrows the current deck's cards. A learner who remembers a phrase from a question or answer has no quick way to jump to that card. The human decision for R-019 is that the panel's existing search box should also match card text.

## What Changes

- The deck navigation panel's search box also searches card questions, answers and multiple-choice option text (case-insensitive, `%`/`_` matched literally). Deck-name matches stay instant, as today; card matches arrive shortly after typing stops.
- Matching cards are listed below the deck results, grouped under their deck (tree order), each showing a question snippet with the match highlighted, and the answer or option snippet when that is where the text matched.
- Card matches honour "Show archived": cards in effectively archived decks appear only while it is on. Inactive decks' cards are listed, as everywhere else in the Library.
- At most 50 card matches are listed; beyond that the panel says how many more matched.
- Selecting a card match opens that card, and makes its deck the current deck (ancestors expanded) so going back lands on the deck with the card listed.
- A new main-process IPC channel `cards:search` does the matching in SQLite.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `library`: "Search decks in the panel" no longer keeps card search out of the panel; new requirements for card matches in the panel search, their grouping and highlighting, archived filtering, the result cap and opening a card match.

## Impact

- `src/main/db/repo.ts` (new `searchCards` query), `src/main/services/cards.ts` (`search`), `src/shared/ipc.ts` + `src/main/ipc.ts` (`cards:search`), `src/shared/types.ts` (result types).
- Renderer: `src/renderer/src/deckNav.ts` (grouping and snippet helpers), `src/renderer/src/components/DeckNav.tsx` (card results list and debounced fetch), `src/renderer/src/screens/Library.tsx` (wires the query and opening a card), `src/renderer/src/styles.css` (result styles).
- No schema migration, no new dependency.

## Assumptions

- The query is matched as one literal substring (after trimming), like the deck-name search, not split into terms like the content pane's keyword search.
- Case-insensitivity follows SQLite's built-in `LIKE`, which folds ASCII letters only; non-ASCII letters must match case exactly. Acceptable for a first version; FTS or ICU can lift it later.
- "Answer match noted" means: when the answer (or, for multiple choice, a wrong option) matched, the result shows a short "Answer:" / "Option:" snippet with the match highlighted under the question.
- Results are capped at 50 cards; ordered with question matches first, then newest first.
- Selecting a card result opens CardDetail (as clicking a row in the card table does) and also makes the card's deck current, so Back shows that deck with the card in it.
- Keyboard highlight (Arrow keys / Enter) still moves through deck matches only; card matches are reached with Tab or the mouse.
