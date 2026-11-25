# Design

## Context

Deck paths are built once in `src/shared/deckTree.ts` (`deckTree`, `deckPaths`, joined by `PATH_SEP`) and rendered in many renderer components. There is no renderer test harness, so behaviour is pinned by pure helpers with unit tests.

## Goals / Non-Goals

**Goals:** one pure `shortPath(path, levels = 3)` helper used at every display site; full path kept for tooltips, aria-labels and matching.

**Non-Goals:** changing how paths are built, stored, exported or searched; CSS truncation; reworking Library layout (T-022 builds on this).

## Decisions

- **Shorten at display time, not in `deckPaths`.** The full-path maps stay the source for matching, tooltips and aria-labels; each display site wraps with `shortPath`. Alternative (a second "short" map) would duplicate state for no gain.
- **Split on `PATH_SEP`.** Deck names may contain "/" without spaces; splitting on " / " matches how paths are joined. A name containing " / " itself would be miscounted — acceptable, as it only affects how many levels are shown.
- **Flash helpers shorten internally.** `movedMessage` and `archivedNote` take the full path and shorten it, so callers can't forget; flash messages have no tooltip.
- **Exam deck label.** `deckLabel(decks)` shortens each name; `deckTitle(decks)` gives the full list for the tooltip.
- **Picker search rows.** `deckOptions` labels search rows with the shortened path; `path` stays full for `title`/`aria-label`.

## Risks / Trade-offs

- [Two decks sharing their last 3 levels look identical] → the tooltip shows the full path.
