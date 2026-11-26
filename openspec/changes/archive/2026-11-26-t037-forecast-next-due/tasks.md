# Tasks

## 1. Server

- [x] 1.1 Add `nextDue: string | null` to `Forecast` in `src/shared/types.ts` and compute it in `StudyStatsService.forecast`
- [x] 1.2 Unit tests for `nextDue`: from the current month, from a future month, none later, and deck states (inactive/archived)

## 2. Calendar

- [x] 2.1 Add `paddedWeeks` (6 rows) to `src/renderer/src/studyStats.ts` with unit tests for 4-, 5- and 6-week months
- [x] 2.2 Render 6 rows in `ForecastCalendar`, and a same-footprint loading state instead of the bare "Loading…" panel
- [x] 2.3 Add the "Next due →" button: jump, select and focus the day; activating it again studies ahead; disabled with a label when nothing is due later
- [x] 2.4 Forecast-block CSS for blank cells and the button
- [x] 2.5 Component test (`StudyStats.test.tsx`): fixed row count across months, jump + study ahead, disabled state

## 3. Checks

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint` pass
