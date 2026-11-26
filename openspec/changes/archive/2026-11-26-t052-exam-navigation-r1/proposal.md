# Proposal

## Why

Review of t052-exam-navigation found two ways to lose work or submit by accident: an unsaved draft was silently dropped when the learner left a question by the navigator, Finish or Skip, and the review step focused "Submit exam", so Enter (saving the last answer) followed by another Enter submitted the exam without any deliberate choice. A few small fixes ride along.

## What Changes

- Leaving a question (navigator jump, Finish, Skip for now) with a changed, non-empty draft saves it first, then moves. An unchanged draft sends nothing. An emptied draft of an answered question keeps the saved answer (answers can be replaced, not cleared).
- The review step focuses its heading, not "Submit exam"; submitting takes a deliberate press of the button.
- "Come back to this" ignores toggles while one is being stored, so a failure can't roll back to a stale value.
- The footer line "Answers are marked when you submit the exam." is removed.
- The service looks up a multiple-choice answer's stored option with the shared option-matching rule.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: drafts are saved when leaving a question; answers can't be cleared; the review step doesn't focus Submit exam.

## Impact

- `src/renderer/src/screens/Exam.tsx`, `Exam.test.tsx`; `src/main/services/exam.ts`; `src/main/domain/mcq.ts` (exports `optionIndex`).

## Assumptions

- A draft is "changed" when its text (free text) or chosen option (multiple choice) differs from the saved answer; whitespace-only text counts as empty.
- If saving the draft on the way out fails, the learner stays on the question with the error shown.
- When saving on the way out answers the last unanswered question, the learner still goes where they asked (e.g. a navigator jump), not to the review step.
