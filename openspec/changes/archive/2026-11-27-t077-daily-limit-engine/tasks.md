## 1. Data and config

- [x] 1.1 Migration 16 `deck_daily_limits`; `Deck.new_per_day`/`reviews_per_day`; `Repo.setDeckLimits` (nulls clear, 0–9999) — verified by `decks.test.ts`
- [x] 1.2 `AppConfig.limits` defaults 30/300, clamped 0–9999 in `ConfigStore.get`, `AppConfigSchema.limits` optional, and `ConfigStore.save` keeps the stored limits when a payload omits them — verified by `config.test.ts`
- [x] 1.3 Repo `dueCardStates` (one query) and `reviewsDoneSince` (live, not undone; indexed by `reviewed_at`) — verified by `study.test.ts`

## 2. Engine

- [x] 2.1 Pure `admit` in `src/main/domain/limits.ts` (per-deck chains to the selection root, learning uncounted) — verified by `limits.test.ts`
- [x] 2.2 `StudyService.due` applies limits unless `aheadTo` or `ignoreLimits` — verified by `study.test.ts` (acceptance scenarios 1–4)
- [x] 2.3 `StudyStatsService.stats` gains `toStudy`/`heldBack`, `forecast` gains `todayHeldBack` — verified by `studyStats.test.ts`

## 3. IPC and checks

- [x] 3.1 `study:due` 4th arg, `decks:setLimits` channel and handler, context wiring — verified by `ipc.test.ts`/typecheck
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass
