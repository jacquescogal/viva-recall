# Proposal

## Why

Exam navigation is hard: the only way around is "Skip for now" (next unanswered), answers can't be changed once given, and each answer is marked the moment it is saved. The user asked for a real-exam flow: jump to any question from a list, flag questions to come back to, change answers freely until the whole exam is submitted, review everything before submitting, and have the grader run only after submission.

## What Changes

- **Question navigator**: the "Question i of n" text of the exam's progress tracker becomes a button ("Question 3 of 12 ▾") that opens a list of every question with its number, a short snippet and marks for answered and flagged. Selecting one jumps to it. It is fully keyboard-operable.
- **Come back to this**: a toggle on the question view flags the question. Flags are stored with the exam, so a resumed exam keeps them.
- **Editable answers**: an answered question opens pre-filled; saving replaces the answer. Answers stay editable until the exam is submitted.
- **BREAKING (behaviour)**: **deferred marking**. During the exam, saving an answer only stores it: no marker request and no multiple-choice check. Submitting the exam marks every saved, unmarked answer once, then shows the results. Answers already marked in older in-progress exams keep their marks. A marking failure at submit keeps the exam submitted, records which answers failed, and the results offer a retry that marks only those.
- **Review step**: "Finish" (or saving the last unanswered question) opens a review screen listing every question with its status (answered / unanswered / flagged) and an answer preview. Selecting a question goes back to it; "Submit exam" ends the exam, confirming first when questions are unanswered or flagged, with both counts.
- The time limit still ends the exam immediately, without the review step.
- Results mark which questions were flagged and show answers that could not be marked yet.
- e2e: the exam check follows deferred marking (no marker call until submit), and new `exam-navigator` and `exam-review` screenshots are taken in light and dark.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: navigator, flags, editable answers, review step, deferred marking at submit with retry for failures; the "marked on answer", "one answer per question" and "marked across the deadline" behaviour is replaced.

## Impact

- `src/main/db/migrations.ts` (migration 11: `flagged`, `mark_error` columns on `exam_answers`), `src/main/db/repo.ts` (exam answer save/flag/mark methods).
- `src/main/services/exam.ts` and its test; `src/shared/types.ts`, `src/shared/ipc.ts` (`exam:flag`), `src/main/ipc.ts`.
- `src/renderer/src/exam.ts` and its test, `src/renderer/src/screens/Exam.tsx`, `Exam.test.tsx`, `ExamResults.tsx`.
- `src/renderer/src/components/SessionProgress.tsx` (a `children` slot for the text), a new `QuestionNavigator.tsx` with tests, `styles.css`.
- `e2e/run.mjs`, README e2e paragraph.

## Assumptions

- Re-saving an answer that already has a mark (older in-progress exams) keeps the mark only when the answer text is unchanged; a changed answer is unmarked again and is marked at submit.
- An answer's think time is summed across the visits that saved it.
- An answer can be replaced but not cleared: once answered, a question stays answered.
- A multiple-choice answer is still checked to be one of the options when it is saved (input validation, not marking), and stored as the option's own text.
- The navigator opens by Tab/Shift+Tab to its button and Enter, Space or ↓; no extra global shortcut is added, so letter and number keys keep working in answers and options.
- The per-question button is labelled "Save" (it no longer marks), and "End exam" becomes "Finish", which opens the review step.
- A running exam whose deadline passed is finished when read, as before; its saved answers are marked when the app opens it (the app calls submit for a finished exam with unmarked answers).
- Marking at submit runs answer by answer in position order, with an optional per-answer progress callback in the service for the live marking screen of a later task; this task shows a simple busy state.
