# Tasks

## 1. Marking screen

- [x] 1.1 Add the `not_answered` state, its muted – mark ("not answered" label), the separate tally item, and progress out of answered questions in `ExamMarking.tsx`; verify with `npm test` (ExamMarking.test.tsx).
- [x] 1.2 Style the muted mark inside the exam marking section of `styles.css`; verify in the e2e marking shots.
- [x] 1.3 Update and extend `ExamMarking.test.tsx`: 3 questions with 1 unanswered (– not ✗, "of 2 answers marked"), the tally's not-answered count, and the score still counting it wrong.

- [x] 1.4 Show "No answers to mark" when nothing was answered (See results enabled); verify in `ExamMarking.test.tsx`.
- [x] 1.5 Show a muted "not answered" badge, not "wrong", for unanswered questions in the results and review mode (`ExamResults.tsx`); verify in `Exam.test.tsx`.

## 2. Parallel marking order

- [x] 2.1 Add an `exam.test.ts` test that queued free-text answers start first come, first served; verify with `npm test`.

## 3. Deterministic e2e exam

- [x] 3.1 Add the "Exam practice" deck (1 MCQ, 2 free-text with checks) to `e2e/fixture.json` and assert it in `src/main/e2e/e2e.test.ts`; verify with `npm test`.
- [x] 3.2 In `e2e/run.mjs`, pick the deck in exam setup, assert exact counts (2 marking, 1 marked, 2 marker calls), wait for the fill transition and mark animations before "exam-marked", and add the not-answered exam with its "exam-not-answered" shot; verify with `npm run e2e` and by reading the shots.
- [x] 3.3 Run `npm test`, `npm run typecheck`, `npm run lint` and `openspec validate t058-marking-not-answered --strict`.
