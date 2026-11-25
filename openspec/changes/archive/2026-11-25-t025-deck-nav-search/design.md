# Design

## Context

After T-022 the deck navigation panel (`DeckNav.tsx`) is display-only: the Library computes its rows with the pure
`navRows` (deckNav.ts) from the App-level `libraryExpanded` list. `matchesDeck` (shared/deckTree.ts) already implements
the deck picker's matching rule (name, or full path when the query has "/").

## Goals / Non-Goals

**Goals:** filter the same row model the panel already renders; keep all filtering and highlight movement pure and
unit-tested; never write to `libraryExpanded` while searching.

**Non-Goals:** searching cards from the panel; persisting the query; ARIA tree/combobox roles (the panel is a plain list
of buttons since the T-022 review).

## Decisions

- **`searchRows(decks, query, showArchived)` in deckNav.ts** returns `NavRow`s (with a new optional `match` flag) for
  matches plus ancestors, ancestors with `expanded: true`. It is computed instead of `navRows` while the query is
  non-blank, so the remembered expansion is untouched and comes back by itself when the query is cleared. Alternative
  considered: temporarily writing expanded ids into `libraryExpanded` and restoring a snapshot — rejected as fragile
  (other code, e.g. import, also writes it).
- **Highlight by deck id** (`moveHighlight(rows, id, dir)`, `enterTarget(rows, id)`), so the highlight survives row
  changes; a highlight no longer among the matches counts as none. Arrow keys move through matches only.
- **`nameHighlight(name, query)`** splits a matching name into before / match / after for a `<mark>`; path queries (or
  names where spacing differs from the query) highlight the whole name.
- **State placement:** the query lives in the Library (it chooses which rows to compute; wiring only), the keyboard
  highlight lives in `DeckNav`.
- While searching, ancestors show a static "▾" (aria-hidden) instead of a toggle button; the current deck keeps
  `aria-current`. The search box is `type="search"` with an aria-label; the empty message is a `role="status"` element.

## Risks / Trade-offs

- [Selecting a deck while searching, then clearing, could leave the current deck inside a collapsed branch] → selecting
  from the results expands the deck's ancestors (`selectFromSearch`, ancestors only, like the other selection paths);
  every other deck keeps its earlier state.
