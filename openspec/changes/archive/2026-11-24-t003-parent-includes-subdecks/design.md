# Design

## Context

`Repo.descendants(deckIds)` (from T-001) returns the given decks plus every subdeck, deduplicated. The renderer has `descendantIds(decks, id)` in `src/shared/deckTree.ts`. Repository queries `dueCards`, `readySchedules` and `countedReviews` take a list of deck ids and return nothing for an empty list; the IPC layer already sends every deck id when the selection is empty.

## Decisions

- **Expand at the service boundary.** `StudyService.due` and every `StudyStatsService` method call `repo.descendants(deckIds)` once and pass the result to the existing queries. Repository SQL stays untouched, keeping edits away from the MCQ `dueCards` change running in parallel (T-008).
- **Library expands in the renderer.** `filterCards(cards, filters, decks)` builds the expanded id set from the shared helper; no IPC is added. Export already sends the `shown` list, so it follows automatically.
- Empty selection: `descendants([])` is `[]`, which preserves current behaviour for callers that pass nothing; the Library treats an empty selection as all decks before expansion.

## Risks / Trade-offs

- One extra recursive query per study/stats call; negligible for the deck counts involved.
