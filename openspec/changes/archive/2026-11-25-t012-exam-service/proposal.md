# Proposal

## Why

Study mode only shows cards that are due, and every answer changes the schedule. Learners preparing for a test want a practice exam instead: a random set of questions from chosen decks, an optional time limit, the results only at the end, and a record they can look at later. None of this should touch their FSRS schedule. This change adds the exam service, its storage and its IPC. The exam screens come later (T-013).

## What Changes

- New storage (migration 8): `exam_sessions` holds the selected decks, size, optional time limit, start and finish times and score. `exam_answers` holds one row per question: the card, a snapshot of the question and answer key, the learner's answer, verdict, reason and answer time.
- Starting an exam samples N distinct ready cards at random from the chosen decks, whether or not they are due. Deck selection follows the study rules: an empty selection means all effectively active decks, subdecks are included, and archived decks never are.
- Answers are marked the same way study marks them. Multiple-choice answers use the multiple-choice rule. Free-text answers go to the configured marker and are decided at the active thresholds. Nothing is written to marks, the FSRS schedule or the review log.
- Verdicts stay hidden until the exam is finished. Finishing scores the exam, and unanswered questions count as wrong.
- With a time limit, an answer that arrives after the deadline is rejected and the exam is finished.
- Finished exams can be listed and opened again, with date, decks, score and each question's verdict and reason.
- New IPC channels: `exam:start`, `exam:answer`, `exam:finish`, `exam:list`, `exam:get`.

## Capabilities

### New Capabilities

- `exam-mode`: timed or untimed practice exams sampled from chosen decks, marked without changing the schedule, saved for later review.

### Modified Capabilities

(none)

## Impact

- `src/main/db/migrations.ts` (migration 8), `src/main/db/repo.ts` (exam queries).
- New `src/main/services/exam.ts` and its tests. `src/main/context.ts` wires the service.
- `src/shared/types.ts` (exam types), `src/shared/ipc.ts` and `src/main/ipc.ts` (channels).
- No changes to existing tables or behaviour.

## Assumptions

- **Manual-marking free-text cards are left out of exams.** Exams show no verdicts until the end and do not ask for self-grading, so a card that the marker never marks cannot be scored. Multiple-choice cards are always included, because multiple choice ignores manual marking in study too. Free-text cards also need an active check set.
- **Fewer eligible cards than requested:** the exam uses every eligible card, and its size is the number of questions it actually has. With no eligible cards, starting fails with a readable message.
- **Uncalibrated marker:** if the sample has any free-text card and the active marker has no calibration profile, starting fails with the same message study uses. No exam is saved.
- **Unsure verdicts** are stored as `unsure` with the marker's reason, and they do not count towards the score. Only `correct` answers score.
- **Marker errors:** a free-text answer whose marking fails is not recorded. The error goes back to the caller so the learner can retry or move on. If the question stays unanswered, it counts as wrong at the end.
- **One answer per question:** a question that already has an answer cannot be answered again.
- **Deadline:** an exam with a time limit that is past its deadline is finished automatically when it is next read (get or list), so an exam left open across a restart still ends up scored.
- **Snapshots:** each question stores its question text, answer key and (for multiple choice) its options when the exam starts. Marking and later review use these snapshots, so results still make sense after a card is edited or deleted. Free-text answers are marked against the check set that was active when the exam started.
- **Answer time** is the thinking time the renderer measures (question shown to submit), the same as `thinkMs` in study.
