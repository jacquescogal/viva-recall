# Design

## Context

Exams today mark each answer inside `exam:answer` (marker call for free text, `markChoice` for multiple choice) and refuse a second answer. The renderer's `ExamRun` moves to the next unanswered question after each answer and finishes the exam when all are answered. T-050 gave Exam the shared `SessionProgress` tracker with a sibling `.session-progress-text` span meant to become a control.

## Decisions

### Storage (migration 11)
`exam_answers` gains `flagged INTEGER NOT NULL DEFAULT 0` and `mark_error TEXT`. No new state column: an answer is
- unanswered: `answered_at IS NULL`;
- saved, not marked: `answered_at IS NOT NULL AND verdict IS NULL` (with `mark_error` set when the last attempt failed);
- marked: `verdict IS NOT NULL`.
Older in-progress exams already have verdicts on their answered rows, so they are "marked" and kept. Finishing still sets unanswered rows to wrong/"not answered".

### Saving (`exam:answer`)
The service validates as before (finished / time-up / position / multiple-choice option) and calls `repo.saveExamAnswer`, a single `UPDATE … WHERE finished_at IS NULL` that replaces the answer, sums the think time, sets `answered_at`, and clears `verdict`/`reason`/`mark_error` unless the text is unchanged. It never awaits, so the old "answer still being marked at the deadline" race (and `recordExamAnswerAfterFinish`) goes away. The reply loses its `marker_error` variant.

### Flags (`exam:flag`)
`exam:flag(examId, position, flagged)` → `repo.setExamFlag`, refused once the exam is finished (or past its deadline, which finishes it).

### Submitting (`exam:finish`)
`ExamService.finish(examId, onProgress?)` is async:
1. If running, `repo.finishExam` at now (or the deadline if late) — the exam is submitted from here on.
2. `markSaved`: the saved, unmarked answers in position order are marked one at a time; each result is written with `repo.recordExamMark` (verdict, reason, rescore) or `repo.recordExamMarkError`. `onProgress({ position, done, total, verdict, error })` is called after each answer — the hook the live marking screen (T-053) will forward as IPC events.
3. Returns the detail.

A per-exam in-memory promise makes concurrent `finish` calls share one marking run, so each answer is marked once. Calling `finish` on a finished exam with unmarked answers is the retry.

`ExamDetail` gains `unmarked` (saved answers without a verdict); `ExamQuestion` gains `answer` and `flagged`; `ExamResult.verdict` becomes `Verdict | null` with `mark_error`.

### Renderer
- `SessionProgress` takes optional `children` that replace the text span; the exam passes `QuestionNavigator`, whose trigger button keeps the `.session-progress-text` class.
- `QuestionNavigator` (components): button with `aria-haspopup="listbox"`/`aria-expanded`; popup `ul[role=listbox]` that takes focus, with `aria-activedescendant`; Up/Down/Home/End move, Enter jumps, Escape/Tab/outside click close. Marks: ● answered, ○ unanswered, ⚑ flagged (not ✓, which T-053 will use for verdicts).
- `ExamRun` keeps a local copy of the questions (answer, answered, flagged) and a `view: 'question' | 'review'`. A question opens pre-filled from its saved answer. After a save: next unanswered question, or the review view when none is left. "Finish" opens review. Review lists every question as a button; "Submit exam" confirms (counts from `submitConfirmText`) when anything is unanswered or flagged, then calls `exam:finish`, showing "Marking answers…" while it runs. The countdown calls the same finish directly from either view.
- Opening a finished exam with `unmarked > 0` calls `exam:finish` first; the results show "not marked" rows and a "Try again" that calls `exam:finish`.

## Risks / Trade-offs

- A slow or down marker now delays the results instead of each answer; the busy state covers it now and T-053 adds live progress.
- Changing an already-marked answer in an older exam drops its mark, so it is marked again at submit; unchanged re-saves keep it.
