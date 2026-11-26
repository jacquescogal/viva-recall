## 1. Forecast calendar

- [x] 1.1 `paddedWeeks` returns 6 consecutive Monday-first weeks of dates from the first visible week; update `studyStats.test.ts` (Feb 2027, Dec 2026, Aug 2027, November seen from the 23rd)
- [x] 1.2 Render adjacent-month days as inert muted `.cal-day.out` cells in `ForecastCalendar`; component tests for muted, inert cells and unchanged Next due / detail behaviour
- [x] 1.3 CSS: `.cal-day.out` styling; drop the 640 px cap on `.cal` and `.cal-detail`

## 2. Study history heatmap

- [x] 2.1 CSS: width-scaled 26-column grid with square cells (8–28 px) and aligned month labels

## 3. e2e and checks

- [x] 3.1 `e2e/run.mjs`: forecast grid fills the panel content width and has no invisible padding cells; heatmap ≥ 70% of the panel content width with square cells; existing height checks kept
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint` and `npm run e2e` pass; review light/dark study screenshots
