# Proposal

## Why

The Library's content pane (T-022, T-024) shows the current deck's header and one flat table of every card in its
subtree. The user asked for the pane to show where the deck sits ("the top of the dock content has the path like
.../a/b/c") and to compartmentalise the deck's contents into its subdecks, the cards directly in it, and the cards in its
subdecks, so the deck can be browsed and managed from the pane (R-010). Agreed names: **Subdecks**, **In this deck**,
**In subdecks**.

## What Changes

- The pane header's title becomes a **breadcrumb** of the current deck's path, shortened to its last 3 levels
  ("… / B / C / D"); each visible ancestor is clickable and selects that deck; the full path is the tooltip.
- Below the header (a sibling of it, not inside it) the pane shows three sections for a deck:
  - **Subdecks**: the direct subdecks with their card and due counts and state badge; clicking one selects it.
  - **In this deck**: a card table of the cards whose deck is the current deck.
  - **In subdecks**: a card table of the cards in decks below it, the Deck column showing the path relative to the
    current deck (full path as tooltip).
  Each section shows its count ("N", or "N of M" while a search or the attention filter applies) and an empty state.
- With **All decks** current: a **Decks** section lists the top-level decks, and one **Cards** section lists every card
  the Library can show (no "In this deck").
- Search, "Needs attention only" and "Show archived" apply to both card sections; selection, Move to… and Export span
  every shown card in both sections. Each section's header checkbox selects or clears that section's cards only, keeping
  the other section's selection.
- An empty current deck shows "No cards in this deck" (not "No cards match" + Clear filters). "No cards match" now offers
  **Clear search**, which clears the search text and attention filter but keeps the current deck.
- The import panel, while no file is picked, follows the current deck: changing deck re-syncs its preselected deck.
- On narrow windows the deck navigation panel stacks above the content pane.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `library`: the card list becomes sectioned (Subdecks / In this deck / In subdecks, or Decks / Cards for All decks);
  breadcrumb; relative deck paths in In subdecks; per-section select-all; clearing a no-match keeps the deck; empty-deck
  state; import preselection re-syncs; narrow-window layout.

## Impact

- `src/renderer/src/deckPane.ts` (+ tests): breadcrumb, sections, subdeck rows, relative paths, import re-sync, clear.
- `src/renderer/src/librarySelection.ts` (+ tests): section select-all keeps other selections.
- `src/renderer/src/components/DeckPane.tsx`: breadcrumb in DeckHeader; SubdeckList component.
- `src/renderer/src/screens/Library.tsx`: renders the sections; CardTable gets an optional deck label map.
- `src/renderer/src/screens/ImportPanel.tsx`: re-sync of the fallback deck before a file is picked.
- `src/renderer/src/styles.css`: breadcrumb, subdeck list, narrow-window rule (colour tokens only).
- No main-process, IPC or data changes.

## Assumptions

- With All decks current, the sections are "Decks" (top-level decks, same row format as Subdecks) and "Cards" (every
  shown card, full deck paths); "In this deck" is hidden because All decks holds no cards of its own.
- The "…" of a truncated breadcrumb is not clickable (hidden ancestors are reachable through the visible ones and the
  panel); the current (last) crumb is not a link. There is no "All decks" crumb; All decks is the panel's root.
- "In this deck" has no Deck column (every row is the current deck).
- Subdeck card counts are the same as the navigation panel's (cards the pane would list, honouring Show archived); due
  counts are the rolled-up due counts from deck stats.
- Selecting a subdeck or an ancestor from the pane expands the navigation panel down to it so it stays visible; filters
  (search, attention, Show archived) are kept, like selecting in the panel.
- Narrow-window rule: at widths of 900px or less the deck panel stacks above the pane, capped at 40% of the window height.
