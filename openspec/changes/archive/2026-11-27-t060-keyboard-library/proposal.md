# Proposal

## Why

The user wants the whole app to be usable with just the keyboard (R-025). In the Library, card rows open only on a
mouse click, the deck tree is a pile of separate buttons with no arrow keys, and the deck management forms, the import
panel and the bulk move picker neither take focus reliably nor give it back when they close.

## What Changes

- Each card row's question becomes a focusable link-style button that opens the card; the select checkbox stays its
  own Tab stop. Going Back from the card page puts focus back on that card's question.
- The deck navigation panel's tree follows the ARIA tree pattern: one Tab stop, Arrow Up/Down move, Arrow Right/Left
  expand, collapse or move to child/parent, Home/End jump, Enter (or Space) opens the deck in the content pane.
- The deck header's New deck, Rename, New subdeck, Move to… and Delete forms, the Import panel and the bulk
  "Move to…" picker use the shared inline-panel behaviour: focus moves into the form when it opens, Esc cancels, and
  focus goes back to the button that opened it (or to the pane heading when that button is gone).
- The flash message is announced as a status; dismissing it puts focus on the pane heading.
- The Library's keys are listed in the shortcuts help.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `library`: card rows open from the keyboard; Back from a card returns focus to its row.
- `keyboard-navigation`: Library deck tree keys, Library inline panels keep keyboard focus, Library shortcuts in the
  help.

## Impact

- `src/renderer/src/screens/Library.tsx`, `ImportPanel.tsx`; `components/DeckNav.tsx`, `components/DeckPane.tsx`;
  `deckNav.ts` (pure tree-key helper); `shortcuts.ts` (LIBRARY block only); `styles.css` ("Library keyboard"
  section only); `App.tsx` (the library route carries the card to refocus).
- Tests: `Library.test.tsx`, `DeckPane.test.tsx`, `deckNav` unit tests.

## Assumptions

- Back from the card page is handled without touching `CardDetail.tsx`: the Library opens a card with
  `back: { name: 'library', focusCard: <id> }`, and CardDetail's existing Back already navigates to `back`. The
  Library focuses that card's question once its rows are listed, if nothing in particular has focus by then.
- "All decks" is a level-1 tree item beside the top-level decks (not their parent), so Arrow Left on a top-level deck
  does nothing, as the tree pattern prescribes for a root-level item.
- While the deck search has text the result rows are still a tree for the arrow keys, but Arrow Right/Left never
  expand or collapse (results show their ancestors expanded and leave the remembered expansion alone); they only move
  to the first child / the parent.
- The bulk move picker keeps opening its list straight away (autoOpen). Its list owns Esc, so the first Esc closes the
  list and a second Esc (focus then on nothing in particular) cancels the move; Cancel is also reachable with Tab.
- After a bulk move the selection is cleared and "Move to…" is disabled, so focus follows the flash route change to
  the pane heading instead of the disabled button.
