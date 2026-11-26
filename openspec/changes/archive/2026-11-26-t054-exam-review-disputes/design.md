# Design

## Context

See proposal.md for why. Today an appeal is tied to a `marks` row (`appeals.mark_id NOT NULL`), and `AppealService` reads the card, the disputed answer, its check results and the check set from that mark, then on confirm applies card fixes through `CardService` and the verdict through the scheduler. Exams deliberately never write `marks`, the review log or FSRS: `exam_answers` snapshots each question with the check set that marks it, and stores verdict and reason, but not the check results. `repo.recordExamMark` only writes answers whose verdict is NULL (so marking stays idempotent), and the exam's score is recounted from the `exam_answers` verdicts.

## Goals / Non-Goals

**Goals:**
- One appeal flow for both study marks and exam answers: same chat, prompt, outcomes, gate and card fixes.
- A changed exam verdict touches only that exam row and its score.

**Non-Goals:**
- Re-marking other exam answers after a check fix (they keep their marks, by decision).
- Disputing from the results list itself; disputes start from the review mode.
- Changing study appeals.

## Decisions

### An exam appeal is an `appeals` row whose subject is the exam answer
Migration 13 rebuilds `appeals` with `mark_id` nullable and adds `exam_id` (FK to `exam_sessions`) and `exam_position`; exactly one subject is set (CHECK). `AppealRow` gains `exam_id`/`exam_position` and `mark_id` becomes nullable.
- *Alternative:* insert a synthetic `marks` row for the exam answer and reuse everything unchanged. Rejected: it would put exam answers in mark history, study stats and suspect flagging, breaking "exams never create marks".
- *Alternative:* a separate `exam_appeals` table. Rejected: the card's appeal history, the Appeal screen and `appeals:get/send/confirm` would all need a second path.

`listAppealsForCard` LEFT JOINs both `marks` and `exam_answers` to find the card, so exam appeals show in card history. `deleteCard` also deletes appeals on that card's exam answers (they reference its check sets), while the exam rows themselves survive as before.

### AppealService works on a "disputed answer", not a mark
`AppealService.context()` resolves the subject into `{ card_id, learner_answer, verdict, subtype, reason, results, check_set_id }` from either the mark or the exam answer. `send` and the gate are unchanged apart from reading that. The prompt's `appealContext` takes the same `DisputedAnswer` shape (a `Pick` of `MarkRow`, so study marks pass as before). `openExam(examId, position)` refuses: unfinished exams, unknown positions, multiple choice ("Multiple-choice answers can't be disputed"), unanswered or not-yet-marked answers, missing card or missing check set. It returns an existing open appeal on the same answer instead of creating a second one.

`confirm` applies card fixes exactly as for a mark (`ambiguous_question`, `saveChecks` with the disputed answer as extra bank entry, `answer_key_wrong`) and adds the bank entry. Only the verdict step branches: a mark goes through `applyVerdict` (FSRS), an exam answer through `repo.overrideExamVerdict`. `ExamService` is not involved, so no in-memory marking state is touched and no `event:exam-mark-progress` is sent.

### What "adjusted" stores
`exam_answers.adjusted_from` holds the verdict the answer had before its first changing appeal; NULL means not adjusted. `overrideExamVerdict(examId, position, verdict, reason, checkSetId)`, in one transaction, only for a finished exam's answered, marked row:
- original = `coalesce(adjusted_from, verdict)`; if the new verdict equals the current one, nothing changes;
- otherwise sets `verdict`, `reason` (the appeal's explanation), `adjusted_from` = original (or NULL if the appeal restored the original), and `check_set_id` to the new version when one was saved;
- then recounts the score.
`ExamResult` exposes `adjusted_from` and `disputable`; `ExamSummary` exposes `adjusted` (any answer adjusted). This is separate from `recordExamMark`, which keeps its `verdict IS NULL` guard.

### Check results are stored with exam marks
Migration 13 also adds `exam_answers.results_json`; `recordExamMark` stores the `markWith` results for free text (NULL for multiple choice and older rows). The appeal agent and the Appeal screen show them as they do for marks; older answers show none.

### Review mode in the Exam screen
`Exam.tsx` gets `review` (exam, position) and `appeal` (exam, position, appealId) phases. `ExamReviewView` (in `ExamResults.tsx`) reuses `SessionProgress` and `QuestionNavigator` (items from results; "answered" = has an answer) and the exam question layout: read-only options with chosen/correct marks, or the answer text; verdict, adjusted badge, reason and correct answer. Dispute calls `appeals:openExam`; the Appeal screen opens in place, and closing it re-reads `exam:get` and returns to the same question. `show()` keeps routing finished exams with unmarked answers to the marking screen; results open as before.

### Carry-overs in exam.ts
- `settle()`: recording the error is in its own try/catch, the progress event is always emitted, and each stored flight promise has `.catch(() => {})`, so a DB failure can't leave an unhandled rejection or a row stuck "marking…".
- `finishIfExpired` (get/list/flag) uses `GRACE_MS`; the finish time is still the deadline.
- `limited()`: a finishing job hands its slot straight to the oldest waiter (the counter isn't decremented), so a new caller can't overtake queued jobs: strict FIFO.

## Risks / Trade-offs

- [Rebuilding `appeals` on existing databases] → done like migration 10: copy columns by name with foreign keys off; covered by a migration test on a v12 database with an existing appeal.
- [An exam's other answers may disagree with the new checks] → by decision; their marks stand. Only disputed answers are adjusted.
- [A card edited after the exam] → the agent gets the card as it is now (it fixes the card) but the exam's check set that marked the answer; the Appeal screen shows the current card.

## Migration Plan

Migration 13 `exam_appeals`: rebuild `appeals`, add `exam_answers.results_json` and `exam_answers.adjusted_from`. No data rewrite; rollback is not supported (as for other migrations).
