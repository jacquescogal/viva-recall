## 1. Shared option check

- [x] 1.1 Export `isOption` from `src/main/domain/mcq.ts` (with a unit test) and use it in `src/main/services/exam.ts` instead of the local `norm`

## 2. Exam screen decisions

- [x] 2.1 Add `enterSubmits` and `autoFinish` to `src/renderer/src/exam.ts` with unit tests
- [x] 2.2 In `Exam.tsx`, block Enter submits while the confirmation is open, show the confirmation busy while finishing, and offer "Try again" when finishing fails

## 3. Specs and checks

- [x] 3.1 MODIFIED and ADDED deltas for exam-mode; `openspec validate --strict`, `npm test`, `npm run typecheck`
