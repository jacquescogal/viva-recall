# Proposal

## Why

The exam service (T-012) can start, mark, finish and save practice exams, but the app has no way to take one. This change adds the Exam screens: setup, the running exam, results and a list of past exams. It also closes two timing gaps the T-012 review found at the deadline, so a timely answer is never lost and a late answer always gets the "time is up" reply.

## What Changes

- New **Exam** entry in the navigation.
- **Setup:** deck picker (multi-select, empty means all active decks), number of questions (default 10), optional time limit in minutes. Enter starts. If the marker is not calibrated, the setup says that exams with free-text cards cannot start until it is.
- **Run:** "Question N of M", a countdown when there is a time limit, the question, and either an answer box (Enter submits, Shift+Enter adds a line) or the multiple-choice options (1–8 choose, Enter submits). After a submit no verdict is shown, and the next unanswered question appears. A marker error can be retried or the question skipped. "End exam" finishes early.
- **Results:** score out of the size, date, decks and, for each question, the question, the learner's answer, the answer key, the verdict and the reason.
- **Past exams:** a list on the Exam screen, newest first, with date, decks and score. Opening one shows its saved results. A running exam can be resumed.
- At countdown zero the screen waits for any answer still being marked, then finishes the exam and shows the results.
- **Service fixes (exam-mode):**
  - An answer that arrived before the deadline is still recorded when the exam was finished at its deadline while the answer was being marked, and the score is updated.
  - An answer to an exam that was already finished at its deadline gets the "time is up" reply with the results, instead of an error.
  - A multiple-choice exam answer that is not one of the question's options is refused with a message about the exam question, not the study wording about editing the card.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: adds the exam screens (setup, run, countdown, results, past exams, keyboard use), answers marked across the deadline, and an option check for multiple-choice exam answers. It also modifies "Finishing and scoring", so that a timely answer still being marked at a deadline finish is accepted.

## Impact

- `src/main/services/exam.ts`, `src/main/db/repo.ts` (record a timely answer after a deadline finish and rescore), `src/main/services/exam.test.ts`.
- New `src/renderer/src/screens/Exam.tsx`, `src/renderer/src/screens/ExamResults.tsx`, and a pure `src/renderer/src/exam.ts` with tests.
- `src/renderer/src/App.tsx` (route and nav item), `src/renderer/src/styles.css`.
- No IPC, type or storage schema changes.

## Assumptions

- **Late but timely answers:** this applies only when the exam finished at its deadline (a deadline finish, whether lazy, explicit after the deadline, or through a late answer). An exam the learner ends early still accepts nothing afterwards. The reply for such an answer is `recorded`.
- **Answers after a deadline finish** return `time_up` with the finished exam. Answers to an exam the learner ended early still fail with "This exam is finished".
- **Uncalibrated marker:** the service rule stays as it is (starting fails only if a free-text card is sampled). The setup screen shows a notice saying so, with a Calibrate button, and still lets the learner start.
- **Question order:** questions are asked in position order. After a submit or skip, the next unanswered question after the current one is shown, wrapping round. When every question has an answer the exam finishes on its own.
- **Ending early** asks for confirmation, because unanswered questions then count as wrong.
- **Past exams** are listed on the Exam setup screen, below the setup panel. Running exams show "in progress" and open into the run screen. Finished ones open into the results.
- **Time limit input** is whole minutes from 1 to 600. An empty field means no limit. The number of questions is 1 to 500.
- **Leaving the Exam screen** during a run does not end the exam. It stays in the past-exams list and can be resumed. A timed exam keeps counting down and is finished at its deadline.
- **ExamSummary** stays the type the past-exams rows use. `exam:list` is unchanged.
