# Proposal

## Why

A mis-tap on a rating (or an Easy upgrade pressed by accident) currently sticks: the card's schedule moves and the
entry counts in statistics, with no way back. Learners need to undo their last rating. This change builds the
main-side engine and the `study:undo` channel; the Undo control, keyboard shortcut and session undo stack are a
separate task.

## What Changes

- Migration 14 `review_log_undone` adds `review_log.undone_at`. Undo can't reuse `superseded_by`: an entry superseded
  by itself already means "retired by a schedule reset, still counted".
- `Scheduler.undo(logId)` marks the card's latest live entry undone and restores the card's FSRS state and due date
  to that entry's `state_before`, in one transaction. It refuses missing, replaced, reset-retired, already undone and
  not-latest entries.
- `StudyService.undo(logId)` adds the archived-deck check and refuses a rating whose mark has an appeal.
- Live-log readers (`listReviewLog` live, `findReviewLogByMark`) and statistics readers (`countedReviews`,
  `countedReviewDays`, `recentAnswerDurations`) ignore undone entries. New `markRatingUndone(markId)`.
- An appeal on a mark whose rating was undone still changes the verdict but applies no rating.
- IPC `study:undo [logId]` returns `{ due_at }` of the restored schedule.
- Card detail's Review log tab labels undone entries "Undone".

## Capabilities

### New Capabilities

### Modified Capabilities
- `review-scheduling`: "Append-only review log" gains the undone marker; new requirement "Undo a rating".

## Impact

`src/main/db/migrations.ts`, `src/main/db/repo.ts`, `src/main/domain/scheduler.ts`, `src/main/services/study.ts`,
`src/main/services/appeals.ts`, `src/main/ipc.ts`, `src/shared/ipc.ts`, `src/shared/types.ts`,
`src/renderer/src/screens/CardDetail.tsx`, and their tests.

## Assumptions

- Human decision: undo refuses a rating whose mark was disputed (has any appeal, open or closed); Undo stops there.
- Only the card's latest live entry can be undone, so earlier entries never need a replay: restoring `state_before`
  of the latest entry equals the state after the previous live entry (or the start state when it was the only one).
- Undoing an Easy upgrade (an override replacement) undoes the whole review: the card returns to the state before
  it, and the replaced Good entry stays superseded rather than coming back.
- An appeal closing on an undone mark sets the mark's `overridden` flag only when a correct/wrong verdict actually
  flips; it never adds a review-log entry.
- `study:undo` returns only `{ due_at }`; the caller already knows the card.
