# Tasks

## 1. Record only marker verdicts

- [x] 1.1 In `Study.tsx`, record a multiple-choice result with no marker verdict (`auto: null`) in the session entry, and update the `SessionEntry.auto` doc comment in `studyStats.ts`; verify with the tests below

## 2. Tests

- [x] 2.1 `studyStats.test.ts`: 2 marked free-text answers (1 correct, 1 wrong) + 1 MCQ gives verdicts 1/1/0 and the MCQ counts as recalled; a retried marked card keeps per-answer verdicts (`npm test`)
- [x] 2.2 `Study.test.tsx`: an all-MCQ session shows no Marker line; a mixed free-text + MCQ session shows "Marker: 1 correct · 1 wrong" without the MCQ answer (`npm test`)

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint` pass; `npm run e2e` study-summary shots show marker counts for the free-text answers only
