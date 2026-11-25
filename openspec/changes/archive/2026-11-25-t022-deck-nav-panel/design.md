# Design

## Context

`LibraryScreen` holds the toolbar (multi-select `DeckPicker`, search, attention, Show archived, selection + Move to…) and the
card table; `App.tsx` keeps `LibraryFilters { deckIds, q, attentionOnly, showArchived }` so filters survive navigation.
`filterCards` already includes subdecks via `descendantIds`. The main `.shell` grid is `190px 1fr`, with `.main` capped at
1100px.

## Goals / Non-Goals

**Goals:** a deck navigation column next to the content pane; one current deck in app-level state; pure, tested logic for
the visible rows, expand/collapse, counts, the import target and the Show-archived fallback.

**Non-Goals:** panel search (T-025), pane sections / breadcrumb (T-023), in-pane deck management (T-024), keyboard tree
navigation beyond normal button focus.

## Decisions

- **State shape.** `LibraryFilters.deckIds: string[]` becomes `deckId: string | null` (null = All decks). Expanded decks are a
  separate app-level `string[]` (`libraryExpanded`) rather than a filter field, so expanding never changes `filtersKey` and
  never clears the row selection. Alternative (one combined object) rejected for that reason.
- **Pure module `deckNav.ts`.** `navRows(decks, expanded, showArchived)` returns the rows to render (depth, whether the deck has
  listed subdecks, expanded flag); `toggleExpanded`, `expandTo(decks, expanded, id)`; `subtreeCounts(cards, decks)`;
  `commonAncestor(decks, ids)`; `currentDeck(decks, deckId, showArchived)` (missing → null, archived while hidden → nearest
  listed ancestor). `DeckNav.tsx` is a thin view over these, so T-025 can filter its rows and T-023/T-024 can read the same
  current deck.
- **Layout.** The Library renders `.library` as a two-column grid (`240px minmax(0, 1fr)`) inside `.main`; `.main` lifts its
  max-width when it contains `.library` (as it already does for `.with-pane`). The panel is sticky and viewport-tall with its
  own scroll, styled only with existing colour tokens.
- **Counts** come from the already fetched card list, filtered by Show archived, so they match what the pane lists.

## Risks / Trade-offs

- [Losing inline deck creation in the Library until T-024] → Write cards still creates decks; noted as an assumption.
- [Wide deck names in a 240px column] → names ellipsize with the full path as the tooltip.
