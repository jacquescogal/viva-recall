# Proposal

## Why

The Library's deck filter is a multi-select dropdown in the toolbar: the deck tree is hidden until opened, and there is no
persistent sense of "where am I" in a nested library. A dedicated deck navigation column, like a file browser, makes the tree
visible at all times and gives the Library a current deck (R-010).

## What Changes

- The Library becomes a three-column layout: | main app sidebar | deck navigation panel | content pane |. The main sidebar,
  including the theme control at its bottom, is unchanged.
- New deck navigation panel: an "All decks" root followed by the deck tree (tree order, siblings by name), each deck with
  an expand/collapse control when it has listed subdecks, its card count, and its state badge (Inactive / Archived, with the
  inherited "· from …" form). Archived decks are listed only while "Show archived" is on.
- Selecting an entry sets the Library's current deck. **BREAKING (UI)**: the current deck replaces the toolbar's multi-select
  deck filter; the content pane lists the current deck's cards and its subdecks' cards ("All decks" lists every visible card).
- The current deck and the expanded decks are kept while the app is open, so they survive opening a card and coming back.
- After an import, the Library selects the deepest common ancestor of the decks that received cards (or "All decks" when they
  share none), expanding the panel down to it.
- Turning "Show archived" off while an archived deck is selected moves the selection to its nearest non-archived ancestor, or
  "All decks".

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `library`: card list layout and deck selection (panel instead of the toolbar multi-deck filter), filter persistence (current
  deck and expansion), import shows the common ancestor, deck filter includes subdecks, Show archived toggle; new deck
  navigation panel requirements.

## Impact

- `src/renderer/src/screens/Library.tsx`, new `src/renderer/src/components/DeckNav.tsx`, new pure module
  `src/renderer/src/deckNav.ts` (+ tests), `src/renderer/src/libraryFilter.ts` (+ tests), `librarySelection.ts` (filters key),
  `src/renderer/src/App.tsx` (app-level Library state), `src/renderer/src/styles.css` (layout, panel styles using tokens).
- No main-process, IPC or database changes.

## Assumptions

- Decks start collapsed; only an import (or a later task) expands decks automatically, by expanding the ancestors of the
  deck it selects.
- Panel counts are the number of cards the pane would list for that entry with the current Show archived setting (own +
  subdeck cards), not the database's rolled-up stats, so they always agree with the pane.
- Removing the toolbar deck picker also removes the Library's inline "Create deck" from that picker. Top-level decks can still
  be created from the Write cards deck picker; in-pane deck management (T-024) will add creation to the Library. The Manage decks
  empty-state hint is updated accordingly.
- A current deck that no longer exists (deleted elsewhere) is treated as "All decks".
- Deck-name search in the panel (T-025), the content-pane sections and breadcrumb (T-023) and in-pane deck management (T-024)
  are out of scope; the existing Manage decks panel keeps working unchanged.
- `deck-management` still says "Library deck filter" in places; the panel now plays that role with the same archived-deck rules,
  so that capability is not modified here.
