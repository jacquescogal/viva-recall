# Proposal

## Why

The T-013 review of the exam screens left a few rough edges: Enter in the free-text answer box still submits while the End-exam confirmation is open, a failed `exam:finish` at countdown zero leaves the learner stuck on an error with no way to finish, the confirmation gives no sign that finishing is under way, and the service duplicates the multiple-choice option normalisation from `domain/mcq.ts`. The "Answer after finishing" scenario also no longer matches the time-up reply that an exam finished at its deadline gives.

## What Changes

- While the End-exam confirmation is open, Enter in the answer box (and the multiple-choice keys, as today) submits nothing.
- When finishing the exam fails (at countdown zero or on request), the error is shown with a "Try again" action that finishes the exam and shows the results.
- While the exam is finishing, the End-exam confirmation shows as busy and can't be confirmed twice.
- `domain/mcq.ts` exports an `isOption` helper; the exam service uses it instead of its own copy of the normalisation.
- The "Answer after finishing" scenario is reworded: an exam ended early refuses answers, and an exam finished at its deadline gets the time-up reply.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `exam-mode`: "Finishing and scoring" (reworded scenario) and "Exam countdown" (retry when finishing fails) are modified; a new "End-exam confirmation while finishing" requirement covers Enter not submitting while confirming and the busy confirmation.

## Impact

- `src/renderer/src/exam.ts` (+ tests): new pure helpers for when Enter submits and when the countdown finishes the exam.
- `src/renderer/src/screens/Exam.tsx`: wires the helpers, finishing state and the retry action.
- `src/main/domain/mcq.ts`, `src/main/services/exam.ts`: shared `isOption`.
- No IPC, schema or data changes.

## Assumptions

- The retry action is offered for any failed finish (countdown zero or End exam), not only at zero; it is the same operation and the same stuck state.
- After a failed finish at zero the countdown does not retry on its own (to avoid a retry loop); the learner uses the retry action.
