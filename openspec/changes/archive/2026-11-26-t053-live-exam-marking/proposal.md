# Proposal

## Why

Since t052, exam answers are only marked after the exam is submitted, so the learner waits on a static "Marking answers…" until every free-text answer has been through the marker. The learner asked to see the marking happen ("so it's not so boring"). The T-052 verify and review also left a few follow-ups on the same code paths.

## What Changes

- After "Submit exam" (and when the time limit ends it), a marking screen shows every question flipping from "marking…" to its mark (✓ correct, ✗ wrong, ? unsure) as the mark arrives, with the shared progress bar filling and a short running tally. Multiple-choice and unanswered questions resolve at once.
- Free-text answers are marked in parallel, at most 3 at a time, in the main process. Each mark (or failure) is pushed to the renderer as a new `event:exam-mark-progress` event, broadcast to every listener, whichever call started the marking.
- A failed mark shows "!" with Retry for that answer and "Retry all failed"; "See results" opens the results once nothing is being marked, with failed answers listed as not marked.
- Marking carries on in main when the learner leaves the screen; opening the exam again shows the marking screen in its current state.
- Animations on the marking screen and the progress bar's fill transition play only without `prefers-reduced-motion: reduce`.
- If loading the marker profile fails, the error is recorded on each pending free-text answer instead of failing the run silently.
- The past exams list shows "· N not marked" beside a finished exam's score when answers are still unmarked.
- When time runs out, a changed, non-empty draft on the question shown is saved before submitting; the service accepts answers for 5 seconds past the deadline while the exam is still running.
- Spec wording: "Reviewing past exams" and "Exam progress" are qualified for answers that are not marked yet; the flag toggle's busy behaviour is stated.
- New tests for the untested leave paths and for opening a finished exam with unmarked answers.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: live marking screen, parallel marking with progress events, per-answer retry, resume, reduced motion, time-up draft saving with a grace window, "N not marked" in the past exams list, and qualified wording for unmarked answers and flag toggles.

## Impact

- `src/main/services/exam.ts` (+ tests): parallel marking with an in-flight map, progress listeners, `submit` (non-waiting) and `retryMark`; grace window for late answers.
- `src/shared/ipc.ts`, `src/main/ipc.ts`: `exam:submit` and `exam:retryMark` channels replace `exam:finish`; new `examMarkProgress` event. `src/preload` allows it through `EVENTS` unchanged.
- `src/shared/types.ts`: `ExamMarkProgress` now carries `exam_id` and `pending`; `ExamResult.marking`.
- Renderer: new `components/ExamMarking.tsx` (+ test), `screens/Exam.tsx`, `screens/ExamResults.tsx`, `components/SessionProgress.tsx` (optional text), `styles.css`.
- e2e (`src/main/e2e/stubs.ts`, `run.ts`, `e2e/run.mjs`): the stub marker can be held so the run shoots the marking screen mid-way and finished, in light and dark.

## Assumptions

- "See results" is enabled once no answer is still being marked (failed answers don't block it); there is no auto-advance, so the learner can read the tally.
- Reopening a finished exam with unmarked answers marks them again (retrying earlier failures), as in t052; answers already being marked are not marked twice.
- The marking bar fills by answers with a mark out of the exam size; unanswered questions count as marked wrong, so the bar starts part-filled.
- The concurrency limit (3) is shared by all exams in the app process, so a second exam's marking can't multiply the marker load.
- The time-up grace window is 5 seconds; an exam already finished (e.g. by being listed after its deadline) still refuses late answers with the time-up reply.
- The e2e "delay" is a hold/release gate on the stub marker rather than a timer, so the mid-way screenshot is deterministic.
- `exam:finish` is dropped from IPC (the renderer no longer waits for marking); `ExamService.finish` stays as the awaiting form.
