# Tasks

## 1. Queue helper

- [x] 1.1 Add `src/renderer/src/studyQueue.ts` with `QueueItem` and `requeue()`, and verify `studyQueue.test.ts` covers the 3-later position, the end-of-queue case and the retry count

## 2. Study session

- [x] 2.1 Re-queue a card graded 1 in `next()` of `Study.tsx`, ending the session against the grown queue, and verify with Study component tests (wrong comes back after 3 cards with total 6; correct retry does not come back and is submitted again; Again on retry comes back again; Hard/Good/Easy does not; last card missed comes back at the end)
- [x] 2.2 Show a "Retry" badge on re-queued cards and record `retry` on their session entries, and verify the badge in the Study tests

## 3. Session summary

- [x] 3.1 Count each card once in `summarize`, add the retry count and per-card retries to the missed list, show them in `StudySummary.tsx`, and verify with `studyStats.test.ts` and a Study test reaching the summary
- [x] 3.2 Specify the retry-aware summary and missed list as MODIFIED `study-stats` requirements (not in `review-scheduling`), and verify `openspec validate --strict` passes
- [x] 3.3 Add Study tests for a wrong answer whose appeal resolves to Good (no retry) and for a retry in a study-ahead session, and verify they pass
- [x] 3.4 Give a re-queued multiple-choice card a fresh shuffle of its options via the shared `shuffleOptions`, and verify with a seeded `requeue` unit test and a Study test where the retry submits the right option by number key

## 4. Checks

- [x] 4.1 Run `npm test`, `npm run typecheck` and `npm run lint` and verify they pass
