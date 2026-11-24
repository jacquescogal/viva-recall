# Design

## Context

`cards:move(cardIds, deckId)` and `cards:duplicate(cardId, deckId)` exist and broadcast cards-changed, which reloads the Library list and the card page. `DeckPicker` has a single mode with `exclude` and `placeholder`, and `deckPaths` gives full deck paths. The Library flash is a route parameter (`nav({ name: 'library', flash })`); navigating to the same route name keeps `LibraryScreen` mounted. There is no renderer test harness, so logic that needs tests lives in pure modules (as `libraryFilter.ts` does).

## Goals / Non-Goals

**Goals:** selection and bulk move in the Library; move and duplicate on the card page; small T-010 and T-007 review follow-ups.

**Non-Goals:** bulk duplicate, bulk delete, or keeping a selection across filter changes or navigation; any change to how the Library filter matches decks (T-003 owns `libraryFilter.ts`).

## Decisions

- **Pure selection module `librarySelection.ts`.** Holds `toggleId`, `toggleAllShown` (add all shown, or remove all shown when they are all selected), `selectAllState` ('none' | 'some' | 'all'), `selectedShown` (selection limited to shown ids, so a card that disappears never counts), `filtersKey` (a stable string for the three filters, used to clear the selection when it changes), `movedMessage` and `moveExclude`. Unit-tested; Library.tsx only wires state. Alternative: inline in Library.tsx — untestable here and grows a file T-003 also edits.
- **Selection is a `Set<string>` in `LibraryScreen` state**, cleared by an effect keyed on `filtersKey(filters)` and after a successful move. `CardTable` takes an optional `selection` prop so Author's use stays unchanged.
- **Move acts when a deck is chosen.** The toolbar "Move to…" button opens an inline picker; `onChange` runs the move. Matches the acceptance flow and keeps one control.
- **Card page actions share one inline panel state** (`none | move | duplicate | delete`), so only one of Move, Duplicate and the delete confirmation is open at a time. State resets when the page's card id changes, because App reuses the `CardDetail` instance when navigating to the copy.
- **`moveCards` checks row counts.** Each `UPDATE … WHERE id = ?` reports `changes`; zero means the card is gone and the transaction throws and rolls back. Removes a `getCard` per id while keeping all-or-nothing.

## Risks / Trade-offs

- [Choosing a deck moves immediately, so a mis-click moves cards] → moves keep all history and are undone by moving back; the flash confirms what happened.
- [App reuses the CardDetail instance across ids] → an effect on `id` resets the actions panel and repair pane.
