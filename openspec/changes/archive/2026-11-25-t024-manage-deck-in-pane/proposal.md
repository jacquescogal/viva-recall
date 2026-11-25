# Proposal

## Why

With the deck navigation panel (T-022) the Library has a current deck, but managing decks still happens in a separate
"Manage decks" panel that repeats the whole tree. The user asked for the deck's cards and its management to live together:
"the deck should also list all the cards ... then you can also manage in this dock" (R-010).

## What Changes

- The content pane gets a header for the current deck: its path, state badge, card and due counts, and the actions that
  used to sit on each Manage decks row: state control (Active / Inactive / Archive, or Unarchive), Rename, New subdeck,
  Move to… (excluding the deck and its subdecks) and Delete (the existing dialog, including the subdeck and
  archived-subdeck note and type-to-confirm for deleting cards).
- With "All decks" current, the header offers **New deck**, which creates a top-level deck. This is now the Library's only
  way to create a top-level deck (T-022 removed the toolbar picker's inline create).
- After the actions the panel follows: a created deck becomes current with its parent expanded; a moved deck stays current
  with its new parent expanded; a deleted deck's parent (or All decks) becomes current; a rename shows the new name in the
  panel, the header and the cards' Deck column.
- Import preselects the current deck as the deck for cards without one.
- **BREAKING (UI)**: the "Manage decks" button and panel are removed.
- `deck-management` requirements that named the Manage decks panel or the "Library deck filter" now name the content pane
  header and the deck navigation panel, keeping every scenario's intent.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `deck-management`: managing a deck moves from the Manage decks panel to the Library content pane header for the current
  deck; New deck on All decks; selection follows create/move/delete; "Library deck filter" wording becomes the deck
  navigation panel.
- `library`: the header holds Import, Export and the current deck's actions (no Manage decks); import preselects the
  current deck.

## Impact

- `src/renderer/src/screens/Library.tsx` (remove `ManageDecks`/`DeckRow`, wire the header), new
  `src/renderer/src/components/DeckPane.tsx` (header + action forms), new pure module `src/renderer/src/deckPane.ts`
  (+ tests) for the header facts and the selection/expansion after each action, `src/renderer/src/screens/ImportPanel.tsx`
  (default deck), `src/renderer/src/deckStates.ts` (doc wording), `src/renderer/src/styles.css` (header styles, tokens only;
  drop the unused Manage decks tree styles).
- No main-process, IPC or database changes.

## Assumptions

- T-023 (pane sections and a clickable breadcrumb) comes later. Until then the header title is the current deck's path
  (shortened as elsewhere, full path as tooltip), so after moving B under C it reads "C / B". The acceptance criteria's
  "breadcrumb" is this title. The header is a separate component that T-023 can extend.
- Import keeps a single Import button in the header. With a deck current, the import panel's "Deck for these cards" starts
  on that deck. With All decks current nothing is preselected. Changing the current deck while the import panel is open
  does not change its choice.
- Deck action forms and the import panel share the header's one-at-a-time slot. Selecting another deck closes an open
  deck action form.
- After a delete, decks the delete removed (the deck itself, plus its subtree with "Delete cards") are dropped from the
  panel's expanded list. When the parent is hidden (archived while Show archived is off), the usual current-deck fallback
  applies.
- Creating or moving a deck keeps the search, attention and Show archived filters as they are, the same as selecting a
  deck in the panel.
- The library spec's Purpose already describes the deck navigation panel (T-022 updated it), so this change leaves it
  alone. Delta specs cannot change a Purpose anyway.
