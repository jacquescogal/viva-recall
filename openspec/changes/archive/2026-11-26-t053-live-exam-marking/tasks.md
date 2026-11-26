# Tasks

## 1. Main process

- [x] 1.1 `ExamService`: in-flight map, shared limiter (3), `submit`, `retryMark`, `onMarkProgress`, profile failure recorded per answer, `ExamResult.marking`, 5 s grace for late answers; verify with new service tests (concurrency, events to every listener, failure + retry, resume, profile failure, grace)
- [x] 1.2 IPC: `exam:submit`, `exam:retryMark` replace `exam:finish`; `EVENTS.examMarkProgress` forwarded in `registerIpc`; verify typecheck and ipc tests

## 2. Renderer

- [x] 2.1 `ExamMarkingView` (components/ExamMarking.tsx) with rows, bar, tally, Retry, Retry all failed, See results; `SessionProgress` `text` prop; styles with reduced-motion guards; verify with a component test
- [x] 2.2 `Exam.tsx`: marking phase after submit/time-up/open/retry, time-up draft save, Enter on marking screen; `ExamResults.tsx`: "· N not marked" and retry into the marking screen; verify with Exam tests (incl. open finished exam with unmarked answers, time-up draft, leave paths: save failure, last-gap jump, blank draft)

## 3. e2e and checks

- [x] 3.1 Stub marker hold/release in the e2e probe; `examChecks` shoots `exam-marking` mid-way and `exam-marked`, checks reduced motion and marker call count; add both to `EXPECTED_SHOTS`; verify `npm run e2e` passes
- [x] 3.2 Run `npm test`, `npm run typecheck`, `npm run lint` and `openspec validate t053-live-exam-marking --strict`
