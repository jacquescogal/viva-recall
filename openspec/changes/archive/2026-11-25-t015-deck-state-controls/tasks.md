## 1. Backend

- [x] 1.1 `listCards` / `cards:list` accept `includeArchived`; archived clash message in `DeckNameTaken`
- [x] 1.2 Shared archived guard on submit, manualRate, selfRate and upgradeEasy, with tests

## 2. Renderer logic

- [x] 2.1 `deckStates.ts` (badges, state choices, picker marks, archived paths) with unit tests
- [x] 2.2 `LibraryFilters.showArchived`, `filterCards` archive filtering and `filtersKey`, with tests

## 3. Screens

- [x] 3.1 `useDecks` / `DeckPicker` `includeArchived`, dimmed inactive and marked archived rows and chips
- [x] 3.2 Manage decks lists archived decks, shows badges and the state control / Unarchive
- [x] 3.3 Library Show archived toggle, archived tag in rows, import-into-archived flash; styles
