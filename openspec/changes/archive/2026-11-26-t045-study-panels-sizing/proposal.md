# Proposal

## Why

R-020, from the S-012 e2e screenshots: the Study history heatmap (T-042) uses about 30% of its panel's width at fixed 11 px cells, and the forecast calendar (T-037) keeps its constant 6-row height with invisible padding rows, so a short month (for example November seen from the 26th: 2 visible weeks) leaves a large blank area, while the grid uses only about 55% of the panel width. The user asked for the forecast's constant height, so that stays; the blank space and the unused width go.

## What Changes

- Forecast calendar: the 6 week rows are now consecutive weeks starting with the month's first visible week. Rows and cells that used to be invisible padding show the adjacent months' days with their day numbers, muted and inert. The grid (and the day detail below it) spans the panel's content width. Height stays constant across months, selection and loading; "Next due →", the day detail area and keyboard navigation behave as before.
- Study history heatmap: the 26-week grid scales to the panel's content width, with square cells sized from the width between a minimum and maximum size, and the month labels follow the same columns. The panel keeps the same footprint while loading and once loaded.
- e2e run: still asserts the forecast panel height is identical across three months and a selection; adds checks that the forecast grid fills the panel's content width, that the heatmap spans at least 70% of the panel's content width with square cells, and that no padding cell is invisible.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: "Forecast calendar" says the month's own days stay in its visible weeks, with adjacent-month days in the remaining rows; "Fixed calendar height" pads with the adjacent months' muted, inert days instead of blank cells; "Constant study history panel size" no longer says a fixed heatmap grid, only one whose size depends on the panel width. Added: "Forecast calendar uses the panel width" and "Heatmap scales to the panel width" (square cells, at least 70% of the content width at 1280×800).

## Impact

- `src/renderer/src/studyStats.ts` (`paddedWeeks` returns 6 rows of dates), `src/renderer/src/components/StudyStats.tsx` (adjacent-month cells), `src/renderer/src/styles.css` (forecast and heatmap blocks only), `e2e/run.mjs` (study checks only).
- Tests: `src/renderer/src/studyStats.test.ts`, `src/renderer/src/components/StudyStats.test.tsx`.

## Assumptions

- Adjacent-month days are **inert**: not buttons, not in the tab order, hidden from assistive tech, and show no due count (the forecast is loaded per month). Navigation to another month stays with ←/→, "Next due →" and the arrow keys, which already cross months. This keeps one tab stop and one data source per month.
- Adjacent-month days are styled as transparent cells (no border, no shade) whose day numbers recede as far as an in-month past day's, so they read differently from in-month days (bordered panel-coloured cells) and from in-month past days (dashed box) in both themes.
- The 6 rows start at the month's first visible week (weeks entirely before today stay hidden, as specified), so for the current month the rows run on into the next month; for a later month they start with the week of the 1st.
- Heatmap cells are 8–28 px squares with a 4 px gap: at the 1280×800 window the grid is about 828 px of a ~985 px content width (~84%); narrower windows shrink the cells down to the minimum before the grid would overflow.
- The forecast cells keep their 48 px minimum height and grow only in width, so the lobby still fits the 1280×800 window without horizontal scroll.
