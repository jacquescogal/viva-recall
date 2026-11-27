# Tasks

## 1. Data and config

- [x] 1.1 Migration 17 `deck_desired_retention`, `Deck.desired_retention`, `Repo.setDeckRetention` and `Repo.deckRetentionForCard` (nearest override up the tree); verify with tests in `src/main/db/decks.test.ts`
- [x] 1.2 `FsrsSettings`, range constants, `AppConfig.fsrs`, schema entry, `clampFsrs`, `ConfigStore.get/save` keeping stored values when omitted; verify in `src/main/config.test.ts`
- [x] 1.3 IPC `decks:setRetention [id, number(0.70–0.97) | null]`; verify in `src/main/ipc.test.ts`

## 2. Scheduler

- [x] 2.1 Replace the module-level instance with cached `fsrsFor(params)`; `step(..., params)` with the maximum-interval hard cap; `Scheduler(repo, paramsFor)` used by `apply` and `replay`; verify with scheduler tests (retention effect, cap at 30 days, deterministic replay with fuzz on)
- [x] 2.2 `AppContext` resolves parameters (deck chain retention, global interval and fuzz); verify with a repo-plus-scheduler test through `cardParams` and a `ConfigStore` that Cell under Bio (0.8) schedules with 0.8 and that a retention change leaves due dates unchanged
- [x] 2.3 Keep existing scheduler, study and stats tests deterministic and passing; run `npm test`, `npm run typecheck && npm run lint`, `npm run e2e`
