# Proposal

## Why

Study and Exam show progress differently: Study has a thin bar whose numbers only appear in a hover/focus popup, and Exam has a plain "Question N of M" line with no bar. The user asked for one tracker in both places: "a progress bar like study with the text question i of n on the right", and chose to drop the hover popup, so the numbers are always visible.

## What Changes

- The shared session progress tracker renders the thin bar with the visible text "Question <current> of <total>" to its right.
- **BREAKING (UI)**: the Study progress popup is removed, with its Escape handling and the bar's Tab stop. The bar is no longer focusable.
- The bar keeps role `progressbar` (min 0, max total, now = finished), and its value text becomes "Question <current> of <total>" instead of "Card i of n · k left".
- Study: unchanged fill rule (cards finished out of the session total, which grows with retries); the text uses the current position in the grown queue.
- Exam: the plain "Question N of M" line in the header is replaced by the same tracker under the heading, filled by the questions answered.
- The Study multiple-choice key handler no longer needs to treat a focused bar as part of the card.
- e2e: the `study-progress-popup` screenshot and its check go; the progress-track size check stays; a new `exam-question` screenshot shows the tracker in an exam.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `review-scheduling`: the Study progress bar gains visible "Question i of n" text (new requirement); the progress popup requirement is removed; the accessible-progress requirement is replaced by one with the new value text and no tab stop; the retry-total requirement names the new text.
- `exam-mode`: the running exam shows the shared progress tracker, filled by answered questions.

## Impact

- `src/renderer/src/components/SessionProgress.tsx` and its test.
- `src/renderer/src/screens/Study.tsx`, `Study.test.tsx`, `Exam.tsx` (plus a new `Exam.test.tsx` for the tracker).
- `src/renderer/src/styles.css` (progress block only).
- `e2e/run.mjs` screenshot list and checks.

## Assumptions

- The text reads "Question" in Study too (not "Card"), as the human asked for "question i of n" for both screens.
- The visible text is not hidden from assistive technology: it is the visible label of the tracker and will become a control in a later exam-navigation task; the bar's value text carries the same words.
- In Exam, "current" is the position of the question shown (position + 1), which may be behind or ahead of the answered count after skipping.
