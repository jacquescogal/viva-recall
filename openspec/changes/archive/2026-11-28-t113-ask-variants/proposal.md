## Why

Free-text cards can now carry up to two reworded questions, but study and exams still always ask the original
wording, so learners can still recall the wording rather than the idea. R-041 decides how they are asked: a card's
first showing is always the original, later reviews and exams pick the original or a fresh reworded question at
random, stale ones are never asked, and the marker grades against the card's own checks using the question as shown.

## What Changes

- A pure choice of the question to ask: the original on a card's first showing, when "Use reworded questions" is off,
  for multiple-choice cards and when the card has no fresh reworded question; otherwise the original or one of its
  fresh reworded questions, uniformly at random. Stale reworded questions are never asked.
- The study queue carries the reworded question picked for each card (none = the original); the Study screen shows it
  and sends which one was shown with the answer. A card put back in the session (a retry) keeps the same wording.
- Every new mark records the question shown (`marks.question_shown`, migration 26). The marker's state uses that
  question; the checks stay the card's own.
- Exams pick each question the same way when they start, and snapshot the question shown, which the marker and
  appeals already use.
- Appeals on a study mark give the appeal agent the question as it was shown, plus the card's question when they
  differ. The appeal prompt's question section wording changes, so its version is bumped.
- No extra model calls: picking and marking a reworded question costs nothing beyond the usual marker request.
- Carry-over from T-110: `study:submit`, `study:manualRate` and `study:selfRate` no longer accept a trailing tz
  argument (main ignored it). `study:submit` instead takes the shown reworded question's id (or null).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `question-variants`: which question is asked in study and exams, and appeals using the question as shown.
- `review-scheduling`: the study queue's shown question, retries keeping their wording, and marks recording the
  question shown.
- `exam-mode`: exams snapshot the question picked when they start.

## Impact

- `src/main/domain/variants.ts` (new, pure `pickQuestion`), `src/main/services/study.ts`, `marking.ts`, `exam.ts`,
  `appeals.ts`, `src/main/prompts/appeal.ts`.
- `src/main/db/migrations.ts` (26: `marks.question_shown`), `src/main/db/repo.ts`.
- `src/shared/types.ts` (`StudyItem.variant`, `MarkRow.question_shown`), `src/shared/ipc.ts`, `src/main/ipc.ts`,
  `src/renderer/src/screens/Study.tsx` (shows the picked question; sends its id).

## Assumptions

- "First showing" means the card has never been rated: its schedule is still New (or it has none). A card reset to
  New, or whose only rating was undone, is shown with its original question again.
- Exams follow the same rule: a never-rated card is asked with its original question in an exam too.
- A study answer is marked against the reworded question the Study screen says it showed, read from the database at
  submit. If that reworded question was deleted in the meantime, the answer is marked and recorded with the card's
  question; if it went stale in the meantime, its text is still used, because that is what the learner saw.
- Marks made before migration 26 have no recorded question (`question_shown` null); appeals on them use the card's
  question as before.
- The appeal agent is told the shown question only when it differs from the card's current question, so appeals on
  study marks of the original question keep the same context as before.
