# Tasks

## 1. Main process

- [x] 1.1 Split `Repo.overrideExamVerdict`: move `check_set_id` (with the new results, or NULL) whenever a new set is given, and change verdict/reason/`adjusted_from` and rescore only on a changed verdict. `AppealService.confirm` passes the disputed answer's confirm-time results. Verify with `examAppeals.test.ts` and the `appeals.test.ts` kept-verdict scenario.
- [x] 1.2 Carry `exam_answers.question` in `disputed()` and show it in `appealContext`, along with the current question when it differs. Relabel the check set "Check set used for marking (version N)" and bump `APPEAL_PROMPT_VERSION`. Verify with `prompts.test.ts` and `appeals.test.ts` (an edited question).
- [x] 1.3 Add bulk `existingCardIds`/`existingCheckSetIds` repo reads and use them in `ExamService.list()`/`get()`. Verify with an `exam.test.ts` spy test (3 exams × 5 answers, one call each, values unchanged).
- [x] 1.4 Move the disputed-answer comment from `appeals:get` to `appeals:context` in `src/shared/ipc.ts` (verify by reading the file).

## 2. Renderer

- [x] 2.1 Add a Source column (Exam/Study badge) to the CardDetail Appeals table. Verify with a `CardDetail.test.tsx` test with one appeal of each kind.

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` and `openspec validate t057-exam-dispute-polish --strict` pass.
