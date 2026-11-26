# Tasks

## 1. Storage and service

- [x] 1.1 Migration 11 (`flagged`, `mark_error` on `exam_answers`) and repo methods `saveExamAnswer`, `setExamFlag`, `recordExamMark`, `recordExamMarkError`; drop `recordExamAnswer`/`recordExamAnswerAfterFinish`; repo/migration tests
- [x] 1.2 Types and IPC: `ExamQuestion.answer/flagged`, `ExamDetail.unmarked`, nullable `ExamResult.verdict` + `mark_error`, `ExamMarkProgress`, no `marker_error` reply; `exam:flag` channel and handler
- [x] 1.3 `ExamService`: store-only `answer`, `flag`, async `finish` marking unmarked answers once with a per-answer progress callback and failure recording; update `exam.test.ts` (no marker call on save, edit, flags, mark once, older marks kept, failures and retry, time limit)

## 2. Renderer

- [x] 2.1 `exam.ts` helpers (reply action → next/review/time-up, snippet, submit confirmation text, list movement) and `exam.test.ts`
- [x] 2.2 `SessionProgress` children slot and `QuestionNavigator` component with keyboard handling; component tests
- [x] 2.3 `ExamRun`: navigator, "Come back to this", pre-filled editable answers, review step, Submit exam with confirmation and busy state, countdown straight to results; results flagged/not-marked rows with retry; `Exam.test.tsx`; styles

## 3. End to end

- [x] 3.1 e2e: deferred-marking marker-call checks, `exam-navigator` and `exam-review` shots (light and dark), README; run `npm run e2e` and inspect the shots
- [x] 3.2 Run `npm test`, `npm run typecheck` and `npm run lint`
