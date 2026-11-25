# Design

## Context

`ExamRun` in `screens/Exam.tsx` holds the running-exam state. Finishing is guarded by an `ending` ref and errors land in a shared `error` state; the countdown effect only finishes when `!error`, so one failed finish at zero leaves the screen stuck. There's no renderer test harness, so decisions live in `src/renderer/src/exam.ts` with unit tests.

## Decisions

- **`enterSubmits({ confirming, busy, finishing })`** in `exam.ts`: false while the confirmation is open, an answer is being saved, or the exam is finishing. Used by both the textarea handler and the multiple-choice key handler.
- **`autoFinish({ remaining, finishing, finishFailed })`** in `exam.ts`: true only when the countdown is at 0, no finish is running and the last finish hasn't failed. A failed finish is retried by the learner, not by the effect, so a persistent failure doesn't loop.
- **Separate `finishError` state** in `ExamRun` (instead of reusing `error`), rendered with a "Try again" button that calls `finish()` again. A `finishing` state (mirroring the `ending` ref) drives `busy` on the `ConfirmPanel` and disables End exam / Try again.
- **`isOption(mcq, text)`** exported from `domain/mcq.ts`, built on the existing private `norm`; `markChoice` uses it via the same `norm`, and the exam service calls `isOption` instead of declaring its own `norm`.

## Risks / Trade-offs

- `ending` ref and `finishing` state both exist: the ref guards against double finishing synchronously, the state re-renders the UI. Kept in step inside `finish()`.
