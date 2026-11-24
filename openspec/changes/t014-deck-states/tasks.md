## 1. Model

- [x] 1.1 Migration 7 adds `decks.state`; `DeckState` type and `state`/`effective_state` on `Deck`
- [x] 1.2 Repo: effective-state CTE, `listDecks({ includeArchived })`, `getDeck` with states, `setDeckState`
- [x] 1.3 Repo: `studyDecks(selected)` selection resolution; `listCards()` and `deckStats` respect state

## 2. Services and IPC

- [x] 2.1 Study and study-stats services resolve selections with `studyDecks`; submit refuses archived cards
- [x] 2.2 IPC: `decks:setState`, `decks:list` options; import/export lookups include archived decks

## 3. Renderer

- [x] 3.1 Study screen sends an empty selection for all decks; forecast breakdown labels rows by full path

## 4. Tests

- [x] 4.1 Tests for every acceptance scenario (states, effective state, study selection, listing, due counts, Library list, IPC validation)
