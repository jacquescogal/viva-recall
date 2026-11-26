# Tasks

## 1. Hide zero marker counts

- [x] 1.1 In `StudySummary.tsx`, render only the non-zero correct/wrong/unsure counts joined by " · ", keeping the `autoTotal > 0` guard and the "wrong because" suffix; verify with `Study.test.tsx`
- [x] 1.2 `Study.test.tsx`: expect "Marker: 2 correct · 1 wrong · wrong because: 1 misconception" in the mixed session; add a test for 1 correct, 1 wrong, 1 MCQ giving "Marker: 1 correct · 1 wrong" (`npm test`)

## 2. Verify

- [x] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass; `npm run e2e` study-summary shots show no "0 unsure"; `openspec validate --strict` passes
