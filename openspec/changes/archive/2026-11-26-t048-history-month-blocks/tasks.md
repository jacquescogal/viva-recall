# Tasks

## 1. Data window

- [x] 1.1 Change `historyDays` to the 1st of the month 5 months back through today (`HISTORY_MONTHS`); update `stats.test.ts` (verify: `npm test`)

## 2. Month blocks

- [x] 2.1 Add pure `historyMonths` / `monthCells` helpers with tests for 6 months, Monday-first padding and day counts (verify: `npm test`)
- [x] 2.2 Render `StudyHistoryPanel` as bordered, labelled month blocks for loading and loaded states; component tests for 6 blocks, labels, day counts, blanks after today, today outline, hover text, same cells while loading (verify: `npm test`)
- [x] 2.3 Replace the heatmap styles with the month-block layout: shared square cell size from the container width, thin rounded border, row that wraps only if needed (verify: e2e screenshots)

## 3. End-to-end

- [x] 3.1 Update `historyChecks` in `e2e/run.mjs`: 6 bordered blocks, square cells, blocks within the panel content width, no horizontal scroll, keep the screenshot; update the README e2e text if it names the old check (verify: `npm run e2e` passes in light and dark)
- [x] 3.2 Run `npm test`, `npm run typecheck`, `npm run lint` (verify: all pass)
