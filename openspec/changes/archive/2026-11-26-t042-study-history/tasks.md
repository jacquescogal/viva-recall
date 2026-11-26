## 1. Main process

- [x] 1.1 Add `countedReviewDays(deckIds)` to the repo with the counted-review filter (verify: service tests exclude superseded entries)
- [x] 1.2 Add `historyDays`, `reviewHeatmap`, `streaks` and `deckRetention` to `src/main/domain/stats.ts`, with unit tests for bucketing, tz boundaries, streaks (today without reviews) and retention (verify: `npm test` on `stats.test.ts`)
- [x] 1.3 Add `StudyStatsService.history` and the `StudyHistory` type, and wire a `study:history` IPC channel next to the other study stats channels (verify: `studyStats.test.ts` covers deck rules, archived decks, superseded entries and 80% (20 reviews))

## 2. Renderer

- [x] 2.1 Add `StudyHistoryPanel` to `StudyStats.tsx` with fixed-size heatmap, streak line and per-deck list, and the styles (verify: component test)
- [x] 2.2 Show it under the Forecast panel in the Study lobby (verify: panel renders in the lobby)
- [x] 2.3 Component test in `StudyStats.test.tsx`: cells and hover text, streaks, retention rows, loading footprint (verify: `npm test`)

## 3. Checks

- [x] 3.1 `npm test`, `npm run typecheck` and `npm run lint` pass
