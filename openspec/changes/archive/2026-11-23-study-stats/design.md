# Design

## Context

See proposal.md for motivation. Relevant current state:

- `review_log` holds rating, source, FSRS state before and after, `reviewed_at` and `superseded_by`. Supersession has two meanings: replaced by another entry (Easy upgrade, appeal override), or **retired by a schedule reset**, where `Scheduler.resetSchedule` points `superseded_by` at the entry's own id.
- `review_log.source` has a CHECK constraint. SQLite can't alter one without rebuilding the table, so this change adds no new source values.
- There's no session concept in the DB. The queue lives in `StudyScreen` state.
- Ratings reach the scheduler from four places: `study:submit` (auto), `study:manualRate`, `study:selfRate` (unsure or marker error), and `AppealService` (`apply` for an unsure mark, `override` for a rated one).
- Navigating to another route unmounts `StudyScreen`, and the `card` route has no `back`.
- There's no chart library. The renderer is plain React and CSS.

## Goals / Non-Goals

**Goals:**
- One place that defines "counted review", so every statistic agrees.
- Statistics are computed in the main process, from SQL plus small pure functions that are unit-tested.
- Timing is recorded from the first release of this change, even before anything displays it well.

**Non-Goals:**
- Practice mode (reviews that don't touch FSRS), or any new rating source.
- Persisted sessions or session history. The summary covers the session just finished.
- A separate Stats screen, long-range history beyond 30 days, or export.
- Changing FSRS parameters or the desired retention.

## Decisions

### 1. Answer duration lives on `marks` and `review_log`

Migration 4 adds `answer_ms INTEGER NULL` to both tables using `ALTER TABLE … ADD COLUMN`.

- The renderer records `shownAt` (`performance.now()`) when a card's question renders, and sends `thinkMs = submitAt - shownAt` with `study:submit`.
- `StudyService.submit` times the marker call and stores `answer_ms = thinkMs + markingMs` on the mark.
- Every scheduler write that has a mark copies `mark.answer_ms`: auto, self-rating an unsure mark, and appeal apply.
- `manualRate`, and `selfRate` after a marker error, have no mark, so the renderer sends `thinkMs` with the rating call.
- `Scheduler.override` copies `answer_ms` from the original entry. `replay` doesn't touch it.
- On a marker-error retry, the time spent on the failed attempt is included. It's rare, and it reflects real session time.

*Alternatives:* only `review_log` (fails for appeals, which apply ratings without the renderer); timing in the main process from `study:due` (wrong for a card the user sits on before starting); inferring from gaps between `reviewed_at` values (noisy, with no value for the first card of a session).

### 2. One "counted reviews" query

`Repo.countedReviews(deckIds, sinceIso)` returns entries `WHERE superseded_by IS NULL OR superseded_by = id`, joined to cards for deck filtering. Retention and maturity use it. `Repo.recentAnswerDurations` applies the same filter for timing, so a replacement and the entry it replaced never both count. A unit test pins the three cases: replaced (excluded), replacement (included), and reset-retired (included).

### 3. Statistics are pure functions over rows

`src/main/domain/stats.ts` holds pure functions that take rows and a time zone offset:
- `retention(entries, now, tzOffset)` reads `state_before.state === Review` (ts-fsrs `State.Review`), treats rating ≥ 2 as recalled, and returns the share, the auto share (`source === 'auto'`) and a 30-day daily series. Below 10 entries, the share is `null`.
- `maturity(currentStates, liveEntries, now, tzOffset)` counts the current number of cards with `stability ≥ 21`. For the trend, it walks each card's **live** entries (not reset-retired ones) in time order, using `state_after.stability` as of each local day's end. A reset card's old stability no longer describes it, so it drops out of the trend. Cards with no reviews since their last reset are never mature, and today's point equals the headline count.
- `perCardTime(recentDurations)` uses the median of the last 50 non-null durations if there are at least 20, otherwise 45 s, and returns `{ ms, estimated }`. The durations come from all decks, not just the selected ones: per-deck medians would hit the 20-answer minimum far less often. The renderer multiplies by a card count for each estimate.
- `bucketByLocalDate(dueRows, now, tzOffset)` buckets cards by local date. Everything at or before today's end goes into today.

`StudyStatsService` runs the queries and calls these. That keeps the logic testable with the existing vitest setup and no DB fixtures.

*Alternative:* SQL aggregation with `date(due_at, 'localtime')`. Rejected because the main process's local time is the right zone, but the logic (reset-retired rows, the review-state filter, the fallback rules) reads better and tests easier in TypeScript. The volume here is tiny: thousands of rows at most.

### 4. Time zone comes from the renderer

The renderer sends `new Date().getTimezoneOffset()` with `study:stats` and `study:forecast`. In Electron, main and renderer share the machine's zone, but passing it explicitly makes the functions pure and lets tests run in any zone, including UTC+8 cases.

### 5. IPC shape

- `study:due(deckIds, aheadTo?: 'YYYY-MM-DD', tzOffset?)`. With `aheadTo`, the cutoff is the end of that local day. `Repo.dueCards` already takes an `at`, so only the cutoff changes. Ordering by `due_at` puts overdue cards first.
- `study:submit(cardId, answer, thinkMs)`, `study:manualRate(cardId, grade, thinkMs)`, `study:selfRate(cardId, markId, grade, thinkMs)`. `thinkMs` is a non-negative integer and is ignored when a mark carries a duration.
- `study:stats(deckIds, tzOffset)` returns `{ due, perCard, retention, maturity }`.
- `study:dueNext(deckIds, tzOffset)` returns `{ tomorrow, week }` for the session summary.
- `study:forecast(deckIds, month: 'YYYY-MM', tzOffset)` returns `{ days: { date, count, byDeck }[], aheadCounts: Record<date, number>, perCard: { ms, estimated } }`, where `aheadCounts` is the running total of each day plus everything before it. The renderer uses `perCard` to compute each day's estimate itself.

### 6. Session summary is built in the renderer from session results

`StudyScreen` already holds each result. It appends a `SessionEntry { cardId, question, auto, grade, disputed, changedByAppeal }` as each card completes; `auto` is the marker's verdict and subtype (null for manual cards and marker errors), and `grade` is null if the card was left unrated. When an appeal closes, it re-reads the card's log through the existing `history:log` channel and applies `appealOutcome`, a pure function: the live entry for that mark gives the final grade, and the outcome changed only if a rating existed before and the card moved between recalled and missed. The appeal screen stays up until this settles, so Next can't record the pre-appeal grade. "Due next" comes from one `study:dueNext` call when the summary opens.

To survive opening a missed card, the summary lives in `App` state, passed to the Study screen as props. The `card` route gains an optional `back: Route`. Returning to `study` with a stored summary shows the summary again. Starting a new session clears it. Ratings don't broadcast card changes, so returning to the lobby bumps a version that refetches the lobby's figures and the calendar.

*Alternative:* add a `session_id` to `review_log`. Rejected for now. The renderer already knows the session, and persisted session history is a non-goal.

### 7. Calendar is a grid of buttons, drawn with CSS

The month grid is a 7-column CSS grid of `<button>` days, Monday first, capped at 640px wide. Weeks entirely before today are hidden, so late in the month the grid isn't mostly dead days. Earlier days of the current week show as inert, dimmed cells. Shading uses 4 steps of an existing accent token, scaled to the busiest day in view, so it works in light and dark. Arrow keys move focus within the grid, wrapping across weeks, and change month at the edges. Sparklines for the retention and maturity trends are inline SVG `<polyline>`s. Retention is plotted as a 7-day rolling share (gaps under 3 reviews), because single days with one or two reviews jump between 0% and 100%. Each sits beside a text figure, so no tooltips are needed. No dependencies. Date arithmetic shared by both processes (`addDays`, `addMonths`, `monthOf`, `monthDays`) lives in `src/shared/dates.ts`.

### 8. Study ahead reuses the session flow

The day detail's "Study ahead (N)" calls `study:due` with `aheadTo` and enters the same session view. The header shows "Studying ahead to Wed 26" so the user knows these aren't all due. Nothing else differs: same ratings, same disputes, same summary.

## Risks / Trade-offs

- [Early reviews gain little stability, so a habit of studying ahead does more work for less benefit] → The detail shows the card count and time before starting. No nudging towards it.
- [Answer time is skewed by walking away mid-card] → The median, not the mean, over the last 50. A cap isn't needed for the median to stay stable.
- [Maturity trend replay is O(reviews)] → It runs only on lobby open and selection change. That's fine at this app's scale, and can be cached by the latest `reviewed_at` if it ever isn't.
- [The forecast shows only each card's *next* due date, so far months look emptier than they'll be] → An accepted property of a forecast. The calendar starts at the current month, where it's accurate.
- [The renderer and DB could disagree on the final grade after an appeal] → The summary re-reads from the DB on appeal close rather than inferring.
- [The `answer_ms` meaning differs slightly between auto (includes marking) and manual (none)] → Documented. Manual cards don't wait on the marker, so the time is still real session time.

## Migration Plan

- Migration 4 (`answer_timing`) adds two nullable columns. Both forward- and backward-compatible: older builds ignore the columns.
- Existing reviews stay untimed. The estimate falls back to 45 s per card until 20 timed reviews exist.
- Rollback: ship the previous build. The columns stay and are unused.
