# Tasks

## 1. Data and config

- [x] 1.1 `src/shared/leech.ts` (`LeechSettings`, bounds, `DEFAULT_LEECH`, `isLeech`, `crossedIntoLeech`), `AppConfig.leech?`, schema entry, `clampLeech`, `ConfigStore.get/save`; verify in `src/main/config.test.ts`
- [x] 1.2 `Card.lapses` and `CardSearchHit.lapses` from the live FSRS state in every card query; verify in a repo test

## 2. Engine

- [x] 2.1 `Scheduler` `onLapsesChanged` hook from `apply`, `undo`, `replay`, `resetSchedule`; verify in `src/main/domain/scheduler.test.ts`
- [x] 2.2 `leechHook` policy (auto-suspend at the crossing, lift on a lowering correction, never `user`) wired in `AppContext`; `StudyService` `becameLeech`/`leechSuspended` on results; verify in `src/main/services/leech.test.ts` (crossing with/without auto-suspend, undo, appeal replay, user suspension, reset, threshold change)
- [x] 2.3 Study screen: no retry for a card the rating auto-suspended
- [x] 2.4 Run `npm test`, `npm run typecheck && npm run lint`, `npm run e2e`
