## 1. Deck counts and delete dialog

- [x] 1.1 Add a repo test: active parent's `deckStats` card total includes an archived subdeck's 3 cards
- [x] 1.2 Extend `subdeckDeleteNote` with an archived count ("including N archived subdecks") and test it
- [x] 1.3 Pass each row's archived direct subdeck count from Manage decks to the delete dialog
- [x] 1.4 Remove the test-only `filterDecks` and its test

## 2. Migration 9

- [x] 2.1 Drop the generic deck-reference discovery from `nestAnkiDecks`; only cards.deck_id and decks rows change
- [x] 2.2 Fix the migration list comment (ids 8, 9, 10) and list 9 before 10
- [x] 2.3 Replace the repoint test with one asserting other tables are untouched; add the "Ratio::" merge test

## 3. Checks

- [x] 3.1 Run validate, tests and typecheck
