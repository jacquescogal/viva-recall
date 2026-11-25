# Design

## Context

`Library.tsx` computes `all` (visible cards), `shown` (filtered by current deck, search, attention) and renders one
`CardTable`. `DeckHeader` (components/DeckPane.tsx) shows `paneTitle(facts)` as an `<h1>`. `deckPane.ts` holds the pane's
pure logic (deckFacts, afterCreate/Move/Delete, importDefaults); `deckNav.ts` holds `expandTo`, `subtreeCounts` (owned
by the parallel T-025 task, so only imported, not edited). There is no renderer test harness: logic must be pure and
unit-tested.

## Goals / Non-Goals

**Goals:** breadcrumb; Subdecks / In this deck / In subdecks (Decks / Cards for All decks); per-section counts and empty
states; one selection across sections; the three review follow-ups (empty deck, import re-sync, narrow layout).

**Non-Goals:** sorting or paging the sections; collapsing sections; drag-and-drop; changes to DeckNav or deckNav.ts.

## Decisions

- **Pure helpers in `deckPane.ts`:**
  - `breadcrumb(decks, deckId)` → `{ crumbs: { id, name, current }[], truncated, path }`: the last 3 levels of the
    ancestor chain plus the deck; `truncated` adds the leading "…". Uses `ancestorIds` from deckNav (import only).
  - `paneSections(shown, all, deckId)` → `{ own, sub, ownTotal, subTotal }`: splits the filtered cards by
    `deck_id === deckId`; totals come from the unfiltered-by-search set (`all` limited to the subtree) for "N of M".
    For All decks, everything is `sub` and the UI titles it "Cards".
  - `subdeckRows(decks, parentId, showArchived, counts, stats)`: direct children (top-level decks for null) in tree
    order, hiding effectively archived decks unless `showArchived`, with count, due and path.
  - `relativeDeckNames(decks, deckId)`: path of each descendant relative to the current deck (the full path map for
    null). CardTable gets an optional `deckLabels` map: the cell shows `shortPath(label)`, the tooltip the full path.
  - `sectionCount(shown, total, filtering)` → "N" / "N of M"; `sectionEmpty(kind, total, hasSubdecks)` → the empty
    message (and whether to offer Clear search).
  - `navigateTo(decks, expanded, deckId)` → PaneSelection with the deck's ancestors expanded (for breadcrumb and
    subdeck clicks, so the new current deck is visible in the panel).
  - `clearSearch(filters)` → filters with `q: ''` and `attentionOnly: false`, deck and Show archived kept. Replaces the
    old `EMPTY_FILTERS` reset, which also dropped the deck (T-022 review).
  - `syncFallback(current, defaults, filePicked)` → the import panel's fallback deck: follows `defaults` until a file is
    picked. ImportPanel applies it in an effect keyed on `defaults.fallbackDeckId`. Chosen over remounting the panel
    with a `key` (would drop a picked file and the user's column choices).
- **Selection across sections:** a single `Selection` set already lives in Library and is checked against `shown`
  (both sections). `toggleAllShown` changes to add/remove only the given ids and keep the rest, so each section's header
  checkbox is independent. With one table (All decks) it behaves as before.
- **Breadcrumb rendering** stays inside `DeckHeader`'s `<h1>` (replacing `paneTitle`, which is removed): ancestor crumbs
  are `button.link`, the current crumb plain text, the `<h1>` carries the full-path tooltip. DeckHeader gains an
  `onNavigate(deckId)` prop.
- **Sections are siblings of DeckHeader** in `library-pane`: a `SubdeckList` component (DeckPane.tsx) inside a `Panel`,
  then two `Panel`s with `CardTable`s in Library.tsx (CardTable lives there; DeckPane.tsx importing from screens would
  be a cycle).
- **Narrow layout:** `@media (max-width: 900px)` makes `.library` one column, the deck nav static with
  `max-height: 40vh` and a bottom border instead of the right one. 900px ≈ 190px app sidebar + 240px panel + a ~470px
  pane, below which the pane gets too narrow for the card table.

## Risks / Trade-offs

- [Two tables mean two scroll regions of content in a long deck] → sections stack in the normal page flow; no nested
  scrolling.
- [`toggleAllShown` semantic change] → callers are only Library's CardTable; existing tests still hold because they
  start from empty or full selections of the same ids; new tests cover keeping other ids.
- [Subdeck due counts come from stats that include archived subdecks] → matches the header's due count (T-024);
  card counts follow the panel.
