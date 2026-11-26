# Design

## Decisions

- `ExamRun` gets a `leave(then)` helper used by the navigator's `onJump`, Finish and Skip. It computes the draft (`choices[choice]` or the answer text when non-blank); if that differs from the question's saved answer it awaits the same save path as the Save button (stores only), and moves only when the save succeeded. The save path takes an optional "where next" override, so a jump goes to the chosen question rather than the next unanswered one or the review step. An emptied or unchanged draft just moves.
- The review heading gets `tabIndex={-1}` and takes focus when the review opens (Submit exam loses `autoFocus`).
- `toggleFlag` keeps an in-flight ref and returns early while a flag request is pending; the button is also disabled meanwhile.
- `optionIndex` is exported from `domain/mcq` and used by `ExamService.answer`.
