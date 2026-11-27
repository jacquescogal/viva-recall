# Tasks

## 1. Storage

- [x] 1.1 Migration 14 `review_log_undone`; `ReviewLogRow.undone_at`
- [x] 1.2 Repo: live and counted queries exclude undone entries; `markReviewLogUndone`, `markRatingUndone`

## 2. Engine

- [x] 2.1 `Scheduler.undo(logId)` with refusals and state restore, tested
- [x] 2.2 `StudyService.undo(logId)`: archived-deck and disputed-mark refusals, tested
- [x] 2.3 `AppealService.applyVerdict`: no rating for an undone mark, tested
- [x] 2.4 Stats exclude undone entries (countedReviews, countedReviewDays, recentAnswerDurations), tested

## 3. Surface

- [x] 3.1 IPC `study:undo [logId]` → `{ due_at }`
- [x] 3.2 Card detail Review log labels undone entries "Undone", tested
