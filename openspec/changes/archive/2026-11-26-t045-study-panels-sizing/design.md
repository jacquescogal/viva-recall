# Design

## Context

`ForecastCalendar` lays out `paddedWeeks(month, today)`: the month's visible weeks (nulls before the 1st and after the last day), then all-null weeks up to `CALENDAR_ROWS` (6). Nulls render as `.cal-day.blank` (`visibility: hidden`). The grid and the day detail are capped at `max-width: 640px`. The heatmap uses fixed `--heat-cell: 11px` columns in a `width: max-content` wrapper.

## Decisions

- **`paddedWeeks` returns dates only.** Start at the Monday of the first visible week (the first visible week's first date, or the Monday before the 1st when that week holds the 1st) and emit 6 × 7 consecutive dates via `addDays`. Rows are still Monday-first; months never need more than 6 rows, so in-month visible days are always included. The loading grid still uses an all-null 6 × 7 array (`.blank`), so loading keeps the same footprint.
- **Adjacent days are rendered by `ForecastCalendar`**, not `CalendarGrid`: when `monthOf(date) !== month` it renders `<div class="cal-day out" aria-hidden>` with the day number and an empty count line (same `CellBody`, so row height is unchanged). Inert by choice (see proposal Assumptions); keyboard moves already change month via `move()`, and every date reachable from a month lands in the target month's visible weeks.
- **Styling** (`.cal-day.out`): transparent background and border, `color: var(--muted)`, default cursor, no hover border, and the day number at opacity 0.36. That equals a past in-month day's number (cell opacity 0.45 × `.cal-num` 0.8), so adjacent days recede at least as much as past ones: --muted at 0.36 over --panel is 1.62:1 in light (#6b6f76 on #fff) and 1.95:1 in dark (#9a9fa7 on #1d2024), the same as past day numbers; in-month future numbers are --ink at 0.8. Past days keep their dashed box and adjacent days have no box, so the two stay distinguishable by shape, and in-month days by their solid border and panel background, in both themes. Remove `max-width: 640px` from `.cal` and `.cal-detail`; columns are already `minmax(0, 1fr)`. Cell min-height stays 48 px so the panel height does not grow.
- **Heatmap**: `.heat-wrap` becomes the full content width; the columns of `.heat-months` and `.heat` are `repeat(26, minmax(8px, 28px))` with `justify-content: start`, rows `auto`, and `.heat-day` uses `width: 100%; aspect-ratio: 1` so cells are square from their column width. The deck list max-width stays (it's text).
- **e2e**: in `forecastChecks`, measure that `.cal`'s width ≈ the panel's content width (clientWidth minus padding) and that no `.cal-day.blank` exists once loaded; in `historyChecks`, assert `.heat` width ≥ 70% of the panel's content width and the first cell's width ≈ height.

## Risks

- Taller heatmap (~7 × 28 + 6 × 4 = 220 px vs ~95 px) pushes the history panel down; the e2e run already scrolls it into view and checks it is inside the window when shot.
