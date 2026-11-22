## 1. Deck data layer

- [x] 1.1 Add migration 3:
  - trim deck names
  - dedupe case-insensitive duplicates, oldest first, as `Name (n)`, skipping any suffix already taken
  - create the unique index on `lower(trim(name))`
- [x] 1.2 Add a `DeckNameTaken` error. In `createDeck` and `renameDeck`:
  - trim the name and reject a blank one
  - check for an existing deck with the same name (excluding the deck's own id for rename)
  - map `SQLITE_CONSTRAINT_UNIQUE` to the same error
- [x] 1.3 Add `deleteDeck(id, {moveTo?})`, inside one `tx`:
  - **move mode:** check the target exists and isn't the deck itself, update `cards.deck_id`, then delete the deck
  - **delete mode:** call `deleteCard` for each card, then delete the deck
  - refuse a deck that has cards when no mode is given
- [x] 1.4 Add `deckStats(at)`, returning `{cards, due}` per deck
- [x] 1.5 Write repo tests:
  - migration dedupe on a seeded database with duplicates
  - duplicate create rejected, ignoring case and whitespace
  - rename changing only case allowed; rename onto another deck's name rejected
  - move keeps FSRS state, marks and the bank
  - delete-with-cards removes all of a card's history
  - deleting a non-empty deck with no mode is refused

## 2. IPC

- [x] 2.1 Add the `decks:rename`, `decks:delete` (`{mode:'move', to} | {mode:'delete_cards'}`) and `decks:stats` channels. Remove `decks:dueCounts`.
- [x] 2.2 Wire the handlers in `src/main/ipc.ts`. Emit `cardsChanged` after create, rename and delete. Make sure the `DeckNameTaken` message reaches the renderer intact.

## 3. Shared renderer components

- [x] 3.1 Build `DeckPicker` (`components/DeckPicker.tsx`):
  - single and multi modes, with chips in multi mode
  - search box, due counts
  - "Create deck “…”" row when nothing matches exactly
  - keyboard navigation; close on outside click or Escape
  - drop selected ids that no longer exist
- [x] 3.2 Build `ConfirmPanel`: a message, an optional typed-confirmation field, and Cancel and Confirm buttons
- [x] 3.3 Add combobox, chip and confirm styles to `styles.css`, using the existing tokens, in light and dark

## 4. Library

- [x] 4.1 Lift `libraryFilters` and `flash` into `App`. Add `flash?` to the `library` route, and clear it on other navigation.
- [x] 4.2 Rework `LibraryScreen`:
  - toolbar with a `DeckPicker` (multi, with creation), the search input and the "Needs attention only" toggle
  - one card table with a Deck column
  - "No cards match" state with a "Clear filters" control
  - remove the sidebar
- [x] 4.3 Filter in the renderer: decks (any selected deck, or all when none), search terms (all must match the question or answer, case-insensitive), and attention (`needs_attention` or `failed`)
- [x] 4.4 Show the flash message, dismissible, at the top of the Library
- [x] 4.5 Build the Manage decks panel:
  - list each deck with its card and due counts
  - inline Rename with an inline error
  - Delete using `ConfirmPanel`: empty decks delete immediately; non-empty decks offer move (target `DeckPicker` excluding this deck, the default) or delete-cards (typed deck name required); move is hidden when no other deck exists

## 5. Write cards and Study

- [x] 5.1 Replace the `<select>` and the "Create 'My deck'" button in `Author.tsx` with a `DeckPicker` (single, with creation). Keep the selection between submits. Disable Submit until a deck is chosen.
- [x] 5.2 Replace the checkboxes in `Study.tsx` with a `DeckPicker` (multi, with due counts, no creation). An empty selection means all decks. Switch the due counts to `decks:stats`.

## 6. Repair pane and Apply navigation

- [x] 6.1 Lay out `CardDetail` with `.with-pane` while repairing:
  - grid with a 380px right column
  - lift the max-width on `.main`
  - leave the attention notice and tab bar in place
- [x] 6.2 Lay out the repair pane:
  - sticky, full height, flex column
  - message list scrolls inside the pane; the options and input stay pinned
  - remove `.chat`'s 50vh cap inside the pane
- [x] 6.3 Switch to the drawer below 1180px: a fixed right drawer, `min(420px, 92vw)` wide, with a shadow and a close button
- [x] 6.4 Give `RepairChat` an `onApplied(label, status)` prop. `CardDetail` navigates to `{name:'library', flash}` with the message for that status. A blocked result keeps the in-pane table and "Apply anyway".
- [x] 6.5 Card delete in the `CardDetail` header goes through `ConfirmPanel`. The message says marks, appeals and review history will be deleted.

## 7. Verification

- [x] 7.1 `npm run typecheck` and `npm test` pass
- [x] 7.2 Manual check in `npm run dev`:
  - creating a duplicate deck from Write cards shows an error
  - creating a deck inline works
  - Library multi-deck filtering and search work, and persist after opening a card and coming back
  - Study across two decks works
  - renaming a deck works
  - deleting a deck with the move option works
  - the repair pane docks on a wide window and becomes a drawer on a narrow one
  - Apply on `correct_answer` lands on the Library with the flash, and the row updates live
