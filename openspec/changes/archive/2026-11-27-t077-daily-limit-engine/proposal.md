# Proposal

## Why

New cards are due the moment they become ready, so importing a few hundred cards puts every one of them into
today's study queue, and a long break piles up hundreds of reviews (R-029). The user needs a daily allowance of new
cards and reviews per deck, so a session shows a manageable amount and the rest waits for later days.

## What Changes

- Each deck gets its own optional daily limits for new cards and for reviews (migration 16 `deck_daily_limits` adds
  `decks.new_per_day` and `decks.reviews_per_day`, NULL = no override, and indexes `review_log(reviewed_at)`). Decks without an override use the Settings
  defaults, which are stored in the app configuration as `limits` (`newPerDay` 30, `reviewsPerDay` 300, each 0–9999).
- The normal study queue is limited: a card is queued only while its deck, and each ancestor deck up to the selected
  deck, still has allowance left for that kind of card today. A parent deck's limit caps the combined cards from it
  and its subdecks; each selected deck (each top-level deck when nothing is selected) gets its own allowance.
- What was already studied today counts against the allowance: live (not replaced, not undone) reviews since the
  start of the local day, classified by the card's state before the review, counted for the card's deck and all of
  its ancestors.
- Cards being learned or relearned are always queued and never use allowance. Study-ahead sessions, a queue asked
  for with `ignoreLimits`, and exams are not limited.
- The study statistics report how many cards today's limited queue holds (`toStudy`) and how many due cards the
  limits hold back (`heldBack.new`, `heldBack.review`); the forecast reports today's held-back cards
  (`todayHeldBack`), for the Study screen (T-079).
- IPC: `study:due` takes an optional fourth argument `{ ignoreLimits?: boolean }`; new `decks:setLimits [id,
  { newPerDay: int|null, reviewsPerDay: int|null }]` sets or clears a deck's overrides (for the deck override UI,
  T-078). `Deck` rows carry `new_per_day` and `reviews_per_day`.

## Capabilities

### New Capabilities

- `daily-limits`: per-deck daily new-card and review limits, their defaults and overrides, what counts as done
  today, how the limited queue is chosen, and the held-back counts.

### Modified Capabilities

- `review-scheduling`: **Due queue** applies the daily limits; **Study ahead** is not limited.

## Impact

- `src/main/db/migrations.ts` (migration 16), `src/main/db/repo.ts` (`setDeckLimits`, today's review counts,
  due card FSRS states), `src/main/domain/limits.ts` (new, pure), `src/main/services/study.ts`,
  `src/main/services/studyStats.ts`, `src/main/config.ts`, `src/main/context.ts` (passes the configured limits to
  the services), `src/main/ipc.ts`, `src/shared/ipc.ts`, `src/shared/types.ts`.
- Renderer test fixtures gain the new required fields (`limits`, `toStudy`, `heldBack`, `todayHeldBack`); no UI
  changes (T-078, T-079).
- Tests: `limits.test.ts` (new), `study.test.ts`, `studyStats.test.ts`, `decks.test.ts`, `config.test.ts`.

## Assumptions

- **Which ancestor limits apply.** A card's deck and its ancestors up to (and including) the highest selected deck
  above it apply; ancestors above the selection do not. With nothing selected, all ancestors apply, so each top-level
  deck has its own allowance. There is no extra cap across all decks: the acceptance line "the 30 global cap still
  applies across all decks" is read, under the per-deck decision, as "the Settings default of 30 applies to every
  deck without an override".
- **Done today is counted per deck, not per selection.** Reviews of a card count against its deck and all of its
  ancestors, whichever selection they were studied in (including study-ahead), so studying a subdeck uses up part of
  its parent's allowance.
- **What counts as done.** A review counts when it is live: not replaced by another entry and not undone. A review
  replaced by a corrected rating counts once (through its replacement, which keeps the same starting state). Reviews
  retired by a schedule reset are no longer live, so they stop counting and the reset card is new again. Undone
  reviews (`undone_at`, migration 14) are left out.
- **Kinds.** A card is new when its FSRS state is New (never reviewed, or every review undone or reset), a review
  card when its state is Review, and learning otherwise (Learning/Relearning). A review counts by the state before
  it: New → new, Review → review, others not counted.
- **New and review allowances are independent**: new cards do not also use review allowance.
- **Held back** counts only due cards (due now) that a limit kept out of the queue; learning cards are never held
  back.
- `todayHeldBack` has the same `{ new, review }` shape as the stats' `heldBack`.
- **Current deck.** Reviews done today count against the card's current deck and its ancestors: a card moved to
  another deck during the day takes its reviews with it. Deleting cards deletes their reviews, so their share of
  today's allowance becomes available again.
