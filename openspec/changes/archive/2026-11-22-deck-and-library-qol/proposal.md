## Why

Day-to-day use exposes friction in three places.

- **Repair chat.** It opens between the card header and the tab bar. That pushes the checks it talks about off screen, and after Apply the user is left on a card whose new checks are still generating.
- **Decks.** They can only be created from the Library sidebar (or as a fixed "My deck" when none exist). Names aren't unique, and a deck can't be renamed or deleted.
- **Library.** It shows one deck at a time and can't be searched, which stops scaling past a few dozen cards.

## What Changes

**Repair chat**
- It opens as a pane docked to the right of the card detail screen. The card header, tab bar and tab content stay in place.
- It becomes an overlay drawer when the window is too narrow for two columns.
- A successful Apply returns the user to the Library with a one-line message saying what was applied.
- An `edit_checks` Apply that the regression gate blocks keeps the user in the chat, showing the flipped verdicts and "Apply anyway".

**Deck picker**
- One searchable deck picker component, in single-select and multi-select modes, used in three places:
  - Write cards: single select, where the user can create a deck by typing a new name.
  - Library: multi-select filter.
  - Study: multi-select. None selected means every deck, as today.
- The picker shows due counts and offers "Create deck '…'" when the search text matches no existing deck name.

**Deck names and management**
- Deck names are unique after trimming, ignoring case. This is enforced by a database index (migration 3), and the migration renames any existing duplicates (`Name (2)`).
- Decks can be renamed, from a "Manage decks" panel in the Library.
- Decks can be deleted from the same panel:
  - An empty deck is deleted immediately.
  - A deck with cards requires a choice: move its cards to another deck (the default), or delete the deck and its cards with all their history, confirmed by typing the deck name.

**Library**
- The Library becomes a toolbar over one card table:
  - a deck picker (multi-select)
  - a keyword search over question and answer
  - a "needs attention only" filter
  - a Deck column
- The deck sidebar is removed.
- The Library's filters and search persist while navigating between screens during a session.

**Card deletion**
- Deleting a card now asks for confirmation. Today it deletes immediately.

**Non-goal**
- Making "Apply anyway" re-settle the regression bank's expected verdicts. Today they go stale and fail again at the next gate. This is a correctness fix and will be its own change.

## Capabilities

### New Capabilities
- `deck-management`: unique deck names; creating, renaming and deleting decks (move or delete cards); the shared searchable deck picker.
- `library`: the Library card list, with multi-deck filtering, keyword search, an attention filter, a deck column and filters that persist across navigation.

### Modified Capabilities
- `card-repair`:
  - "Fix with assistant" opens as a right-docked pane that leaves the tab bar in place.
  - "Applying an option" navigates to the Library on success and stays in the chat when blocked.
- `card-authoring`:
  - Cards are written into a deck chosen with the deck picker, which can create a deck.
  - Deleting a card requires confirmation.
- `review-scheduling`: the due queue's deck selection uses the multi-select deck picker, and an empty selection means all decks.

## Impact

- **DB:** migration 3 adds a unique index on `decks` (trimmed name, ignoring case) and dedupes existing names first. The repo gains `renameDeck` validation, `deleteDeck(id, {moveTo?})` (per-card cleanup in one transaction) and `moveCards`.
- **IPC:** new `decks:rename`, `decks:delete` and `decks:stats` (card and due counts, replacing `decks:dueCounts`). `decks:create` returns a readable error on a duplicate name.
- **Renderer:**
  - New components: `DeckPicker` and `ConfirmPanel`.
  - Reworked screens: `Library.tsx`, `Author.tsx`, `Study.tsx`, the `CardDetail.tsx` layout, and `Repair.tsx` (navigation after Apply).
  - `App.tsx` holds the Library filter state and a flash message.
- **Styles:** split-pane and drawer layout, combobox styles.
- **Tests:** repo tests for uniqueness, dedupe migration, rename, delete-with-move and delete-with-cards; service tests for repair apply results.
