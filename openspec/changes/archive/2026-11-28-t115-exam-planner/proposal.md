# Proposal

## Why

A learner with an exam on a fixed date has no way to tell whether the deck's daily new-card limit will start every card in time, how heavy the daily reviews will get, or how much they are likely to remember on the day. The planner gives that as advice for one deck at a time (subdecks included). Scheduling itself does not change.

## What Changes

- Every deck gets an optional exam date (a local calendar date), set and cleared from the main process. A new migration (number 25) adds the column.
- A pure, deterministic planner computes the plan for a deck: days left, cards not started yet, new cards per day needed to start every card a buffer of days before the exam, whether the deck's current new-card limit meets that, expected reviews per day until the exam and the mean predicted recall on exam day.
- A planner service and IPC channels: set or clear a deck's exam date, get its plan, and apply the plan's suggestion as the deck's daily new-card limit through the existing daily-limits setter.
- No screen yet; a later task builds the UI on these channels.

## Capabilities

### New Capabilities
- `exam-planner`: a deck's exam date and the advice computed for it (days left, new cards per day needed, expected reviews, predicted recall on exam day).

### Modified Capabilities
- `daily-limits`: a deck's new-card override can also be set by applying an exam plan's suggestion; the review override is kept.

## Impact

- `src/main/db/migrations.ts` (migration 25, `decks.exam_date`), `src/main/db/repo.ts` (set/clear exam date).
- New `src/main/domain/planner.ts` and `src/main/services/planner.ts`, with tests.
- `src/shared/types.ts` (`Deck.exam_date`, `ExamPlan`), `src/shared/ipc.ts` and `src/main/ipc.ts` (new channels), `src/main/context.ts` (wiring).
- The preload bridge exposes every channel in `CHANNELS` already, so it needs no change.
- Small knock-on edits: `isCalendarDate`/`daysBetween` in `src/shared/dates.ts`; `exam_date: null` in two test deck fixtures; the migration-23 tests check that migration 23 ran instead of assuming it is the latest.

## Assumptions

- The buffer is a number of whole days (default 2, 0–30) passed with each plan request; it is not stored. Only the exam date is stored.
- "Days left" is the number of local calendar days from today to the exam date, the same local days the daily limits count (from the renderer's time zone offset). Cards can be started on today and the following days up to, but not including, the buffer days before the exam: with 12 days left and a 2-day buffer that is 10 days, today included.
- New cards already started today count against today's allowance, as the daily limits count them, so the needed limit is `ceil((not started + new started today) / start days)`.
- When the exam is closer than the buffer, every card must start today: the start days are 1. The suggestion is capped at the highest daily limit (9999).
- The plan covers the deck and the subdecks a study session of that deck covers (those sharing its effective state); archived decks are never included. Only ready, unsuspended cards count; cards still being written or that failed are left out.
- The "current limit" compared against is the deck's own effective new-card limit (its override, else the Settings default). Subdecks' own lower limits are not considered.
- Expected reviews and predicted recall come from a simulation with the scheduler's own intervals at each card's desired retention, fuzz off, assuming every showing is rated Good, and new cards started at the suggested rate in due order. Every showing counts as a review, including a new card's first showing and same-day learning steps. The review limit is not applied: the figure is the demand.
- Predicted recall is the mean retrievability of the included cards at the start of the exam day; a card never started counts as 0. It is null when the deck has no cards.
- With no unstarted cards, or an exam today or past, there is no suggestion and apply is refused.
