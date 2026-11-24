# Design

## Context

T-001 gave decks a `parent_id`, `decks:create(name, parentId|null)`, `decks:move(deckId, parentId|null)`, rolled-up `decks:stats`, and a refusal to delete a deck with subdecks. The renderer loads everything through `useDecks()` (`decks:list` + `decks:stats`), so it already has the whole deck list in memory. The renderer has no DOM test setup; tests are vitest in a node environment.

## Goals / Non-Goals

**Goals:**
- One pure, tested helper that computes tree order, depth and full paths from `Deck[]`, shared by picker and Manage decks.
- Picker keyboard behaviour unchanged: the highlight walks the visible rows in order.

**Non-Goals:**
- Collapsing/expanding tree branches.
- Deleting decks with subdecks (T-002), drag-and-drop moves, hierarchy-aware CSV import.

## Decisions

- **Shared `deckTree.ts` instead of per-deck IPC.** `deckTree(decks)` returns rows `{ deck, depth, path }` in depth-first order, siblings sorted with `localeCompare(..., { sensitivity: 'base' })`-style case-insensitive comparison. Decks whose parent is missing, or that sit on a cycle, are treated as top-level so no deck is ever hidden. `descendantIds(decks, id)` gives a deck plus its subdecks (for Move targets). `matchesDeck(row, query)` matches the normalised query against the lower-cased path when it contains "/", otherwise against the name. `deckOptions` and `canCreateTopLevel` compute the picker's rows and create offer so they can be unit-tested without a DOM. Alternative considered: a `decks:paths` channel — rejected, it duplicates data the renderer already has and adds round trips.
- **Two list modes in the picker.** Empty search → tree rows with `padding-left` per depth and the deck's own name. Non-empty search → filtered rows labelled with the full path, still in tree order. `rows` stays a flat array, so the existing `hi` index / ArrowUp / ArrowDown / Enter logic is untouched.
- **"Top level" option.** A `topLevel` prop on single mode adds a first row "Top level" that calls `onChange(null)`; with it, `value === null` is labelled "Top level". This keeps "Move to…" on the shared picker component as the spec requires, rather than a native `<select>`.
- **Manage decks rows.** `ManageDecks` iterates `deckTree(decks)`; `DeckRow` gets `depth`, `path`, and `hasChildren`. Each row has a mode (`view | rename | subdeck | move | delete`). Delete on a deck with children shows a notice instead of calling IPC; any IPC error is still shown through `ErrorNotice`.

## Risks / Trade-offs

- [Names containing " / " make paths ambiguous] → accepted; names are not restricted by this change.
- [Large deck lists re-sort on every render] → `useMemo` on `decks`; deck counts are small.
