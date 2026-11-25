# Tasks

## 1. Storage

- [x] 1.1 Add migration 8 (`exam_sessions`, `exam_answers`) and the exam types in `src/shared/types.ts`; verified by the migration applying in `memoryRepo()` during tests
- [x] 1.2 Add repo methods: `examCandidates`, `createExam`, `getExamRow`/`listExamRows`, `examAnswers`, `recordExamAnswer` (conditional), `finishExam`; verified by exam.test.ts

## 2. Service

- [x] 2.1 `ExamService.start`: deck resolution, eligibility, random distinct sample, option shuffle, calibration check, snapshots; tests for sampling (40→10, some not due), fewer cards, none, archived/non-ready, manual marking, uncalibrated
- [x] 2.2 `ExamService.answer`: deadline check first, MCQ via `markChoice`, free text via `markWith` at active thresholds, one answer per question, marker errors not recorded; tests including "no marks / fsrs / review_log written"
- [x] 2.3 `finish`, `get`, `list`: scoring, unanswered as wrong, hidden results while running, auto-finish of expired exams, history after card deletion; tests for each scenario

## 3. Wiring

- [x] 3.1 Wire `ExamService` in `AppContext` and add `exam:start|answer|finish|list|get` channels and handlers; verified by channel-validation tests in `src/shared/ipc.test.ts` and `npm run typecheck`
- [x] 3.2 Run `npm test`, `npm run typecheck` and `openspec validate t012-exam-service --strict`, and fix any failures
