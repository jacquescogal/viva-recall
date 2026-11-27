# Tasks

## 1. Data

- [x] 1.1 Migration 20 `buried_by_log`; `setBuried` records the burying rating (null by default); `dueSiblingIds`, `cardsBuriedBy`, `moveBuriedBy`; verify with `npm run typecheck`
- [x] 1.2 Fold the note kind into Card SELECTs as `noteKindOf('c')`, drop `noteKindStmt`; verify with `npm test`

## 2. Study

- [x] 2.1 One card per note in `todayQueue` (before `admit`) and in study-ahead / `ignoreLimits` queues; verify with new cases in `src/main/services/suspension.test.ts`
- [x] 2.2 Ratings bury due siblings and report `buriedSiblings`; Easy upgrade moves the record; undo unburies; verify with new cases in `src/main/services/suspension.test.ts`
- [x] 2.3 Optional trailing tz on `study:submit`, `study:manualRate`, `study:selfRate`; Study screen sends it; verify with `npm run typecheck` and `npm run e2e`

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t087-sibling-burying --strict` pass
