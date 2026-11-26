# Design

## Context

`historyDays` (main) returns 26 Monday-first weeks ending this week; `StudyHistoryPanel` lays them out as one 26 × 7 CSS grid that scales its columns to the panel width (T-045). The new layout groups days by calendar month.

## Goals / Non-Goals

**Goals:** six month blocks, uniform square cells sized from the panel width, identical footprint while loading.

**Non-Goals:** changing shading, streaks, recall by deck, or the IPC shape (`StudyHistory` keeps `today` and `days`).

## Decisions

- **Window in main.** `historyDays` starts on the 1st of the month 5 months before today's (`HISTORY_MONTHS = 6`) and ends today. The renderer keeps "busiest day shown" meaning the same days it draws. Alternative (renderer slicing the old 26 weeks) leaves the oldest month partial.
- **Pure layout helpers in the component module.** `historyMonths(today)` lists the 6 `YYYY-MM` months; `monthCells(month)` returns the month's cells in column order: `null` padding before the 1st (its Monday-first weekday), every date, `null` padding to fill the last week column. The panel looks counts up by date; a date after today renders blank. Loading uses the same helpers with the renderer's local today, so loading and loaded render the same cells.
- **One cell size for every block, from the container width.** The blocks' row is a CSS size container; each block sets `--cols` (its week columns) and the row sets `--heat-cols` (all blocks' columns). The cell size is `clamp(min, (100cqw − per-block chrome − gaps) / total columns, max)`, so all blocks share one square cell size and the row fills the width up to the max. Alternative: flex-grow proportional to columns gives slightly different cell sizes per block because of fixed per-column gaps.
- **Wrapping.** The row is `flex-wrap: wrap`; with the minimum cell size it only wraps on very narrow panels.

## Risks / Trade-offs

- [Container query units need Chromium ≥ 105] → Electron 33 ships Chromium 130.
- [Loading month computed in the renderer can differ from main's at a month boundary midnight] → only for one load; the layout then follows main's today.
