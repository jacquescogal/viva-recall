# Tasks

## 1. Text helpers

- [x] 1.1 `heldBackTotal`, `heldBackText` and `limitScopeText` in `studyStats.ts` — verified by `studyStats.test.ts`

## 2. Study lobby

- [x] 2.1 Lobby line "{toStudy} to study today · {due} due", estimate for toStudy, held-back line with the limit that applies — verified by `Study.test.tsx`
- [x] 2.2 "Study them anyway" button (Tab after Start session) calling `study:due` with `{ ignoreLimits: true }` and the "Beyond daily limits" badge; Start session default unchanged — verified by `Study.test.tsx`

## 3. Forecast

- [x] 3.1 Today's cell label/tooltip and day detail say how many are held back by daily limits, panel size unchanged — verified by `StudyStats.test.tsx`

## 4. End to end and checks

- [x] 4.1 e2e `study-lobby-limits` screenshot and Tab-and-Enter "Study them anyway" step in `e2e/run.mjs`, screenshots read in light and dark
- [x] 4.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass
