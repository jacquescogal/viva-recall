# Design

## Context

See proposal.md (Why). The Progress and Forecast panels already compute in `StudyStatsService` from `repo.studyDecks(selected)` (deck selection and deck-state rules) and `repo.countedReviews` (superseded entries excluded, reset-retired entries kept), with local dates from `localDate(at, tz)` where `tz` is the renderer's `getTimezoneOffset()`. The Forecast panel was just made a fixed size (T-037); this panel follows the same approach.

## Goals / Non-Goals

- Goals: one round trip per selection change; pure, unit-testable functions for heatmap buckets, streaks and per-deck retention; a panel whose size never changes.
- Non-goals: selecting a heatmap day, keyboard navigation of the heatmap, any reward or nudge around streaks.

## Decisions

- **New `study:history` channel** (`[deckIds, tz]` → `StudyHistory`), placed next to `study:stats`/`study:forecast`/`study:dueNext` in both IPC files. Extending `study:stats` was considered, but `study:stats` is also fetched for the lobby headline, and the history query reads all history for the longest streak; keeping it separate lets the panel load on its own like the forecast does, and keeps the IPC diff to one grouped line per file.
- **Lean repo query** `countedReviewDays(deckIds)` returning `{ reviewed_at, rating, deck_id }` with exactly the `countedReviews` filter (`superseded_by IS NULL OR superseded_by = id`). Per-deck retention needs the card's deck, which `ReviewLogRow` lacks, and the full rows (with JSON states) are not needed.
- **Pure functions in `src/main/domain/stats.ts`**: `historyDays(now, tz)` (the 26-week Monday-first window ending today), `reviewHeatmap(entries, now, tz)`, `streaks(entries, now, tz)` and `deckRetention(entries, now, tz)`. They reuse `localDate`, `lastDays`, `WINDOW_DAYS` and `MIN_RETENTION_REVIEWS`, so the window and threshold match the Progress panel.
- **Retries count as reviews.** Each counted review log entry is one review. A same-session retry (T-039) is its own log entry, so a miss followed by a correct retry counts as one miss and one pass, in the heatmap, the streak and retention. Superseded entries (Easy upgrades, appeal overturns) are replaced by their replacement, as everywhere else.
- **Current streak**: start at today if today has a review, otherwise at yesterday, and count back consecutive days. Today without a review therefore never breaks the streak before it ends. **Longest streak**: longest run of consecutive local dates in all history (at least the current streak).
- **Days are returned from main**, not computed in the renderer: `today` plus `days` (oldest first, from the window's Monday through today). The renderer only chunks them into week columns and pads the future days of the current week, so the tz rule lives in one place.
- **Shading** reuses the forecast's `shade(count, max)` (0–4, relative to the busiest day shown).
- **Colours** use existing tokens only: empty is `var(--line)`; steps 1–4 are `color-mix(in srgb, var(--accent) 40% / 60% / 80% / 100%, var(--panel))`. Contrast against the panel background (WCAG relative luminance, computed from the token values):

  | | empty | s1 | s2 | s3 | s4 |
  |---|---|---|---|---|---|
  | light (`--panel` #ffffff, `--accent` #2f5bea) | 1.29 | 1.85 | 2.61 | 3.79 | 5.52 |
  | dark (`--panel` #1d2024, `--accent` #6d8dff) | 1.27 | 1.96 | 2.79 | 3.93 | 5.38 |

  Adjacent steps differ by 1.41–1.46 (light) and 1.37–1.55 (dark), so each step is distinguishable from the next; the forecast's 12/28/50/75% mix was rejected for the heatmap because its first step is only 1.08 from empty (light) and cells there carry no number. The hover title carries the exact count, so colour is not the only cue.
- **Fixed size**: cells are a fixed 11 px square with a 3 px gap in a 26 × 7 CSS grid with a fixed month-label row; the streak line is a single line; the deck list has a fixed height (6 rows) and scrolls. The loading state renders the same grid (blank cells), a blank streak line and the empty list box.
- **Labels stay short** (the user has been removing helper text): "Study history", "Current streak", "Longest", deck name, "80% (20 reviews)", "not enough data (6 reviews)". No explanatory paragraphs.

## Risks / Trade-offs

- [Reading all counted reviews for the longest streak grows with history] → the query selects three narrow columns, one row per review; tens of thousands of rows is well within a single synchronous SQLite read.
- [Native `title` tooltips are slow to appear] → each cell also has an `aria-label` with the same text; acceptable for a glanceable heatmap.

## Migration Plan

None: no schema change; the new channel is additive.
