# Design

## Context

See proposal.md for motivation. Daily limits count local days from the renderer's `getTimezoneOffset()` (`localDate`/`localDayStart` in `src/main/domain/stats.ts`), and a selected deck's study session covers `Repo.studyDecks([deckId])` (subdecks sharing its effective state, archived never). `Repo.readySchedules` gives the ready, unsuspended cards of those decks with their FSRS states in due order; the planner reads the same cards through the leaner `Repo.readyStateRows` (same filter, raw rows, no ORDER BY) and sorts them by effective due date itself, which is faster for large decks. The scheduler's pure `step()` (ts-fsrs 4.7.1) gives the next state for a rating, and `Repo.setDeckLimits` is the one daily-limits setter.

## Goals / Non-Goals

**Goals:**
- A pure `planExam()` in `src/main/domain/planner.ts`: no clock, no database, no randomness; the same input always gives the same `ExamPlan`.
- A thin `PlannerService` that gathers the inputs, plus IPC to set/clear the date, get the plan and apply it.

**Non-Goals:**
- Any UI (a later task), any change to how cards are scheduled or queued, storing the buffer.

## Decisions

- **Storage.** Migration 25 adds `decks.exam_date TEXT` (NULL = none). `Deck.exam_date` comes through the existing `d.*` deck queries. `Repo.setDeckExamDate(deckId, date | null)` checks that the string is a real calendar date (round-trips through `Date.UTC`).
- **Input shape.** `planExam({ cards: { state, desiredRetention }[], now, tz, examDate, bufferDays, currentNewPerDay, newStartedToday, maximumInterval })`. The service resolves each card's desired retention once per deck with `Repo.deckRetention` and `effectiveRetention`, the same inheritance the scheduler uses, rather than per card.
- **Day arithmetic.** Today is `localDate(now, tz)`; days left is the calendar difference from today to the exam date, computed on date strings, so it never depends on the time of day. Day `k` of the projection is `addDays(today, k)` and spans `[localDayStart, localDayStart + 24h)`, the same boundaries `reviewsDoneSince` uses for "today". The renderer sends one fixed offset (as for the daily limits), so every later day uses today's offset: today's boundaries are exact, but day buckets after a daylight-saving change may be off by an hour. Accepted: after a change, predicted recall is taken at an instant an hour off the exam day's real start, and expected reviews per day can move slightly (cards due within that hour land on a neighbouring day). Days left, the needed new cards per day and the suggestion are counted on calendar dates and are unaffected.
- **Needed rate.** `startDays = max(1, daysLeft − buffer)`; `needed = min(9999, ceil((unstarted + newStartedToday) / startDays))`. Counting today's started cards matches the limiter, which subtracts them from today's allowance.
- **Projection.** Cards are bucketed by the projection day their due date falls on (overdue → today). Each day, every card due by the end of that day is shown at `max(due, day start, now)`, rated Good (fuzz off, the card's retention, the global maximum interval), and re-bucketed by its new due date; same-day learning steps are shown again that day. New cards are started in due order: on day 0 `needed − newStartedToday`, then `needed` a day, until none are left. The projection runs to the day before the exam. Rated-Good-only was chosen over an expected-value mix of ratings because it stays deterministic and uses exactly the scheduler's intervals; it is optimistic (no lapses), noted as an assumption.
- **Grouping.** Every showing is rated Good with fuzz off, so cards with the same schedule and retention follow the same path. The projection steps groups with a count: the new cards started on one day with one retention are one group (each starts from a fresh empty state at that day's start; the reps and lapses a reset card carries never affect its intervals), and cards being learned or relearned with identical state and retention share one. Review cards are one group each: real schedules rarely match, and keying them cost more than it saved. This is exact, not an approximation; a test checks it against the per-card projection (`src/main/testing/referencePlanner.ts`) on 3,000 mixed cards.
- **Review steps without conversions.** New and learning groups go through the scheduler's `step()`. A Review-state Good rating is computed on plain numbers with the same ts-fsrs 4.7.1 formulas `step()` uses (`forgetting_curve`, `next_recall_stability`, `next_interval` with Hard kept a day below Good, `next_difficulty`, elapsed days between UTC calendar dates, then `step()`'s maximum-interval cap), so the inner loop makes no `Date` objects or stored-state copies. The equivalence test fails if a library upgrade changes those formulas.
- **Recall.** Mean over every card's projected state of what ts-fsrs `get_retrievability` gives (whole days since the last review on `forgetting_curve`; New → 0), at `localDayStart(examDate, tz)`.
- **No plan without a date.** `PlannerService.plan` returns `null` for a deck with no exam date; `apply` refuses it like a plan without a suggestion.
- **IPC.** `decks:setExamDate [deckId, date|null]` (broadcasts cards-changed like other deck edits), `planner:plan [deckId, tz, bufferDays?]` and `planner:apply [deckId, tz, bufferDays?]` (sets `new_per_day` via `setDeckLimits`, keeping `reviews_per_day`, broadcasts cards-changed). The preload bridge already allows every `CHANNELS` key.

## Risks / Trade-offs

- [Large decks and far-off exams are slow on the main thread] → work is per showing, not cards × days, and the projection stops after 3650 days. Measured on a busy 4-core dev container with 50,000 cards (half new, half in review with stabilities from 0.5 to 200 days) and an exam 365 days out: `planExam` takes 135–185 ms for about 183,000 showings (the first, per-card version through `step()` took about 1.3 s); the whole `planner:plan` call, with reading the 50,000 schedules from SQLite (about 85 ms) and parsing and sorting them, about 270–310 ms. A test keeps `planExam` under 500 ms for that case. If larger decks need it, the read and the projection can move to a worker without changing the result.
- [Rated-Good-only projection under-counts reviews and over-states recall] → stated in the spec as the model; the UI can word it as an estimate.
- [Subdeck limits lower than the deck's may still hold cards back] → the plan compares against the deck's own limit only; recorded as an assumption.

## Migration Plan

Migration 25 is additive (nullable column); existing decks get no exam date. Rollback is restoring a pre-migration backup like any other migration. The number may be renumbered by the lead on merge if another task takes it.
