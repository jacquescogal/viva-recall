# Proposal

## Why

R-019: the Study screen shows what is coming (forecast) and how recall is going overall (Progress), but not what the user has actually done day by day, how consistently they study, or which decks they are forgetting. The user decided this belongs on the Study screen, under the forecast.

## What Changes

- A new "Study history" panel on the Study screen's deck view, directly under the Forecast panel, with:
  - a review heatmap of the last 26 weeks: one cell per local day, shaded by the number of counted reviews, with the date and count on hover;
  - the current and longest streak of local days with at least one counted review (today without reviews yet does not break the current streak);
  - recall by deck ("Recall by deck · all reviews, 30 days"): the share of counted reviews not rated Again, with the review count, or "not enough data" below 10 reviews.
- The figures are computed in the main process over a new `study:history` IPC channel, from the same counted reviews (superseded entries excluded), deck selection, deck-state rules and local-date handling as the forecast and Progress panels.
- The panel has a fixed size (fixed heatmap grid, one streak line, a fixed-height deck list that scrolls) and the same footprint while loading.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: adds requirements for the study history panel (heatmap, streaks, recall by deck, deck rules, fixed size), and clarifies that the existing Retention requirement is the Progress panel's review-state figure.

## Impact

- `src/main/domain/stats.ts` (pure heatmap/streak/per-deck retention functions), `src/main/services/studyStats.ts` (`history`), `src/main/db/repo.ts` (a lean counted-review query with each card's deck), `src/shared/types.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts` (one new channel next to the other `study:*` stats channels).
- `src/renderer/src/components/StudyStats.tsx` (new `StudyHistoryPanel`), the lobby part of `src/renderer/src/screens/Study.tsx`, and a new block in `src/renderer/src/styles.css`.
- Tests: `src/main/domain/stats.test.ts`, `src/main/services/studyStats.test.ts`, `src/renderer/src/components/StudyStats.test.tsx`, and a `study:history` stub in `src/renderer/src/screens/Study.test.tsx` (the lobby now loads it).

## Assumptions

- "Last ~6 months" is 26 calendar weeks, Monday first like the forecast calendar, ending with the current week; days after today are blank cells so the grid is always 26 × 7.
- Streaks count days with at least one counted review in the selected decks. The longest streak looks at all history, not only the 26 weeks shown.
- Recall by deck counts every counted review in the window, whatever the card's FSRS state (the task defines it as "share of reviews not rated 1"). This differs on purpose from the Progress panel's retention, which only counts review-state cards. The "not enough data" threshold is the same 10 reviews as Progress retention.
- Each deck is listed under its own path (a selected parent and its subdecks are separate rows). Decks with no reviews in the window are left out; with none at all the list reads "No reviews in the last 30 days".
- The main `study-stats` spec's Purpose says "There are no streaks or other gamification". The streak is a plain figure (no rewards, badges or prompts), and R-019 asks for it explicitly; the Purpose line should be updated when the specs are synced, since a delta cannot change it.
