# Tasks

## 1. Service fixes

- [x] 1.1 Record a timely answer after a deadline finish and rescore (`recordExamAnswerAfterFinish` in repo; `ExamService.answer`); verified by an exam.test.ts case where the deadline finish lands during marking
- [x] 1.2 Return `time_up` for answers to an exam finished at its deadline, and refuse an MCQ answer that is not one of the options with an exam message; verified by exam.test.ts

## 2. Renderer logic

- [ ] 2.1 Add `src/renderer/src/exam.ts` (`parseExamSetup`, `remainingMs`, `formatCountdown`, `nextUnanswered`, `replyAction`) with unit tests in `exam.test.ts`

## 3. Screens

- [ ] 3.1 `ExamResults.tsx`: results view (score, date, decks, per-question answer/key/verdict/reason) and past-exams list; verified by `npm run typecheck`
- [ ] 3.2 `Exam.tsx`: setup (deck picker, size, time limit, calibration notice), run (Question N of M, countdown, free text/MCQ with Study keys, no verdict, marker error retry/skip, end early), countdown-zero finish waiting for in-flight answers, results, resume; verified by `npm run typecheck`
- [ ] 3.3 Add the Exam route and nav item in `App.tsx` and the styles; verified by `npm run typecheck`

## 4. Verification

- [ ] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate t013-exam-screens --strict` (and all specs strict), and fix any failures
