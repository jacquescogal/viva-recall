# Proposal

## Why

On the marking screen an unanswered question shows ✗, the same as a wrong answer, and the progress reads "N of size marked", counting questions that were never answered and so never need marking. The learner can't tell "I got it wrong" from "I didn't answer it". The e2e exam flow also samples random cards from all decks, so how many free-text answers get marked (and what the marking shots show) changes from run to run, and the "exam-marked" shot can be taken mid-animation.

## What Changes

- The marking screen shows an unanswered question with its own muted "not answered" mark (–), not ✗.
- The marking progress bar and text count only answered questions: "N of A answers marked", where A is how many questions were answered.
- With nothing answered, the progress reads "No answers to mark" (See results stays available).
- The results list and the review mode show an unanswered question with a muted "not answered" badge instead of the red "wrong" one.
- The tally shows a separate "N not answered" item when any question was left unanswered.
- Scoring is unchanged: an unanswered question still counts as wrong in the score.
- The "Parallel marking" requirement states that queued free-text answers start in first-come, first-served order (as the marking limiter already does).
- e2e: a dedicated exam deck (1 multiple-choice and 2 free-text cards with pre-generated checks) is seeded and picked in exam setup, so the exam always has 1 multiple-choice and 2 free-text answers and its counts are asserted exactly; a short second exam leaves the free-text questions unanswered to cover the "not answered" mark; "exam-marked" is shot after the progress fill's transition and the marks' animations end.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `exam-mode`: "Exam results screen" (muted not-answered badge in the results and review, still scored wrong), "Live marking screen" (not-answered mark, progress out of answered questions, separate tally) and "Parallel marking" (first-come, first-served start order).

## Impact

- `src/renderer/src/components/ExamMarking.tsx` and its test; `src/renderer/src/screens/ExamResults.tsx` (results and review badges) with a test in `Exam.test.tsx`; `src/renderer/src/styles.css` (exam marking section only).
- `src/main/services/exam.test.ts`: a test pinning the FIFO start order (behaviour already implemented).
- `e2e/fixture.json`, `e2e/run.mjs`, `src/main/e2e/e2e.test.ts`.
- No IPC, data or scoring change.

## Assumptions

- "Not answered" is decided by `learner_answer === null` on the result, as finishing records unanswered questions with no answer.
- The not-answered mark keeps the `settled` class (it is a settled state and animates in like other marks), plus a `muted` class for its colour.
- The not-answered tally item is shown only when at least one question is unanswered; ✓ and ✗ stay always shown as before.
- The ✗ tally item counts only answered questions marked wrong; the score still counts unanswered questions as wrong.
- The e2e covers the not-answered mark with a second, short exam (answer only the multiple-choice question) rather than leaving a question unanswered in the main flow, so the main flow keeps exactly 1 multiple-choice and 2 free-text answers marked. It adds one screenshot, "exam-not-answered", per theme.
- The exam deck's cards have no review history and are due months ahead, so they don't change the study queue, history or the forecast's checks. The atom card's answer mentions the nucleus, so the Library "nucleus" search now finds 2 cards and its expectation is updated.
