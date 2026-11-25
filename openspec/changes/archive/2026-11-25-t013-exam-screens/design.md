# Design

## Context

`ExamService` (src/main/services/exam.ts) and the `exam:*` IPC channels exist. `exam:get` on a running exam returns positional questions with an `answered` flag and the deadline. `exam:answer` replies `recorded | time_up | marker_error`. The repo's `recordExamAnswer` only writes while the exam is unfinished. So if a deadline finish lands while a free-text answer is being marked, that timely answer is dropped and the call throws "This exam is finished". The Study screen already has the keyboard plumbing (`useKey`, `keyAction`, `isHeldEnter`, `choiceKey`, `nothingFocused`) and the multiple-choice option UI.

## Goals / Non-Goals

**Goals:** exam setup/run/results/past-exams screens that reuse the Study keyboard rules, and service-side deadline handling, so the UI never has to be clever to avoid losing answers.

**Non-Goals:** no new IPC channels or types, no deleting exams, no linking results to the card editor, no change to study screens.

## Decisions

- **Deadline handling lives in the service.** When `recordExamAnswer` fails because the exam is finished, and the exam finished at its deadline (`finished_at === deadline`) and the answer arrived by the deadline, a new repo method `recordExamAnswerAfterFinish` writes the answer to the still-unanswered row and recomputes the score, all in one transaction. An answer whose session is already finished at its deadline returns `time_up` with the exam. A renderer-only fix (waiting before finishing) can't cover a lazy finish from a list or get call in another view. The renderer still waits for its in-flight answer before finishing at zero, so the results it shows already include that answer.
- **Pure renderer module `src/renderer/src/exam.ts`:** `parseExamSetup` (validates the question count and time limit), `remainingMs`/`formatCountdown` (countdown), `nextUnanswered` (which question comes next, wrapping round), and `replyAction` (maps an `exam:answer` reply to `next | finish | results | error`). Unit tested without a renderer harness.
- **One screen component with phases.** `ExamScreen` holds `setup | running(exam, position) | results(exam)`. `ExamResults.tsx` exports `ExamResultsView` and `PastExamsList`. Past exams sit on the setup phase and reload whenever it is shown.
- **Countdown:** a 250 ms interval updates `now` while running with a deadline. The first tick at or past zero sets an `ending` ref, awaits the in-flight submit promise (errors ignored), then calls `exam:finish`. The service records a deadline finish because the call comes after the deadline. A submit reply that arrives once `ending` is set is ignored.
- **Invalid MCQ option** is checked in the service before `markChoice`, with an exam-specific message.

## Risks / Trade-offs

- [The renderer clock runs slightly ahead of or behind main] → Main is authoritative. If the renderer's finish lands just before the deadline, `finish` records a manual finish at that instant. That is harmless, because nothing can still be in flight: the renderer waited for its submit.
- [Leaving the screen mid-exam] → The exam stays running and can be resumed from the list. A timed one is finished lazily at its deadline.
