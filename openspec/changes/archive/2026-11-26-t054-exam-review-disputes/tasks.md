# Tasks

## 1. Data

- [x] 1.1 Migration 13: rebuild `appeals` (nullable `mark_id`, `exam_id`, `exam_position`), add `exam_answers.results_json` and `adjusted_from`; verify with a migration test on a v12 database holding an appeal
- [x] 1.2 Repo: exam appeals (create/find open/list for card/delete with card), results stored by `recordExamMark`, `overrideExamVerdict` with rescore; verify with repo-level assertions in the service tests

## 2. Services and IPC

- [x] 2.1 `AppealService.openExam` + disputed-answer context + exam verdict branch in `confirm`; prompt takes the disputed answer; verify with appeals tests (verdict change updates the exam only, check fix lands on the card, bank grows, MCQ refused, no FSRS/review-log change, other exams untouched)
- [x] 2.2 `ExamService`: `adjusted`, `adjusted_from`, `disputable`; carry-overs (settle error path, grace window on reads/flags, FIFO limiter); verify with exam tests
- [x] 2.3 IPC `appeals:openExam` and the `appeals:context` disputed-answer shape; verify with typecheck and the ipc test

## 3. Renderer

- [x] 3.1 Review mode and Dispute in `Exam.tsx`/`ExamResults.tsx`, adjusted score on results and past exams, exam label in `Appeal.tsx`, styles; verify with Exam component tests
- [x] 3.2 ExamMarking unmount test (listener removed, no `exam:get` after unmount)

## 4. Integration

- [x] 4.1 e2e: open Review questions after the results and shoot `exam-review-dispute` with the Dispute action; `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass; `openspec validate t054-exam-review-disputes --strict` passes
