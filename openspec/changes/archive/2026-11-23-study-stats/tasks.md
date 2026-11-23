# Tasks

## 1. Answer timing

- [x] 1.1 Add migration 4 `answer_timing` with nullable `answer_ms INTEGER` on `marks` and `review_log`; add `answer_ms: number | null` to `MarkRow` and `ReviewLogRow`; verify with a repo test that opens a DB on migration 3 data, migrates, and reads existing rows as `null`
- [x] 1.2 `Scheduler.apply` takes `answerMs`, and `override` copies the original's `answer_ms` to the replacement (`replay` leaves it alone); verify in `scheduler.test.ts` that Easy upgrade and appeal override both keep the duration, and the superseded entry keeps its own
- [x] 1.3 `StudyService.submit` takes `thinkMs`, times the marker call, stores `thinkMs + markingMs` on the mark and the auto log entry; `selfRate` on a mark copies `mark.answer_ms`; `manualRate` and marker-error `selfRate` store the `thinkMs` passed in; verify with service tests using the fake marker and a fixed clock
- [x] 1.4 `AppealService` passes the mark's `answer_ms` when it applies a rating to an unsure mark; verify in `appeals.test.ts`
- [x] 1.5 Extend `study:submit`, `study:manualRate` and `study:selfRate` with a non-negative integer `thinkMs` in `shared/ipc.ts`, `main/ipc.ts` and preload types; the Study screen records `shownAt` per card and sends `thinkMs`; verify with `npm run typecheck`, and by studying three cards in `npm run dev` and checking their `answer_ms` in the DB
  - Typecheck passes; durations per path are pinned by `study.test.ts`, `appeals.test.ts` and `scheduler.test.ts`. The live-app DB check runs as part of 6.2.

## 2. Statistics core

- [x] 2.1 Add `Repo.countedReviews(deckIds, sinceIso)` (`superseded_by IS NULL OR superseded_by = id`, deck filter); verify with a repo test covering replaced (excluded), replacement (included) and reset-retired (included) entries
- [x] 2.2 Add `src/main/domain/stats.ts` with `estimateMs`, `retention`, `maturity` and `bucketByLocalDate`, as in design §3; verify with `stats.test.ts` covering every scenario in the `study-stats` spec's Time estimate, Retention, Mature cards and Forecast calendar requirements, including the UTC+8 boundary case and the under-10 / under-20 thresholds
- [x] 2.3 Add `StudyStatsService` and IPC `study:stats(deckIds, tzOffset)`, `study:forecast(deckIds, month, tzOffset)` with running `aheadCounts`, and `study:dueNext(deckIds, tzOffset)` for the summary; verify with a service test over a seeded DB (two decks, mixed due dates) that checks deck filtering and the ahead totals

## 3. Study ahead

- [x] 3.1 `study:due` takes optional `aheadTo` (`YYYY-MM-DD`) and `tzOffset`; the cutoff becomes the end of that local day; verify in a service test that the queue holds overdue, then tomorrow's, then the chosen day's cards in due order, filtered by deck
- [x] 3.2 Session header shows "Studying ahead to <day>" for ahead sessions; verify in `npm run dev` that an ahead session rates and reschedules from now (the card's new due date in Library is computed from today)

## 4. Study lobby

- [x] 4.1 Lobby shows "N due · ~M min", with the estimate label when fallback applies and nothing when no cards are due; reloads on deck selection change; verify in `npm run dev` with a fresh DB (estimate label) and after 20+ timed reviews (median)
- [x] 4.2 Progress panel: retention %, auto-marked share, 30-day sparkline, "not enough data yet" state, mature count with its sparkline; inline SVG with text labels, tokens for light and dark; verify by checking both themes and the empty state
- [x] 4.3 Forecast calendar: month grid of day buttons, local dates, today includes overdue, 4-step shading by the busiest day, previous/next month with no going before this month, "nothing due this month" state; verify against seeded data that day counts match `study:forecast`
- [x] 4.4 Day detail: count, estimate, per-deck counts; "Study ahead (N) · ~M min" button for future days with cards due on or before them; "Start session" pointer for today; verify that the ahead button's N equals the session length it starts
- [x] 4.5 Calendar keyboard: arrows move between days (wrapping across weeks, changing month at the edges), Enter/Space selects, Tab reaches Study ahead, Enter with nothing focused still starts the normal session; verify with a keyboard-only pass, and confirm the existing `keys.test.ts` still passes

## 5. Session summary

- [x] 5.1 Add an App-level session-summary store, and an optional `back` on the `card` route; record a `SessionEntry` per completed card; after an appeal closes, re-read the final grade via `history:log`; verify with `npm run typecheck`
- [x] 5.2 Summary view: reviewed count and time, recalled vs missed, auto verdict counts with wrong split by subtype, disputes and changed outcomes, due tomorrow / next 7 days; Back keeps focus and Enter goes back; "Nothing is due." unchanged for empty sessions; verify in `npm run dev` with a mixed session including one overturned dispute
- [x] 5.3 Missed list in study order; selecting a question opens card detail, and its back returns to the same summary; no list when nothing was missed; starting a new session clears the stored summary; verify by opening a missed card and returning

## 6. Integration check

- [x] 6.1 Run `npm run typecheck` and `npm test`, and confirm both pass
- [x] 6.2 In `npm run dev`, run a full flow: lobby figures for one deck and for all decks, pick a future day, study ahead through correct, wrong, unsure and manual cards, dispute one, finish, open a missed card and come back; confirm the calendar and estimate update afterwards; record any snags in this change
  - Done in the built Electron app under Xvfb, driven by Playwright, against a seeded DB (3 decks, 30 days of timed history) with live Jev marking. Lobby: 3 due · ~2 min, 82% retention (57 reviews, 75% auto-marked), 19 mature; narrowing to Chemistry changed every figure. Calendar: → ×4 + Enter selected Fri 27 (2 cards; Chemistry 1 · Economics 1); ↓ ×2 crossed into December. Study ahead: 7 cards, header "Studying ahead to Fri, Nov 27"; manual, live correct, live unsure (self-rated), and a dispute closed unconfirmed. Summary: 6 recalled · 1 missed, 1 correct · 1 unsure, 1 dispute (0 changed); the missed card opened and "← Session summary" returned to it; Enter went back to the lobby with the calendar updated. DB: every review has `answer_ms`; auto and unsure entries match their mark. Untimed DB: "~2 min (estimate)" and "Not enough data yet (7 of 10 reviews)". Dark theme checked.
  - Snags found and fixed: the daily retention line jumped between 0% and 100% (now a 7-day rolling share); late in the month the grid was mostly past days (whole past weeks are now hidden); today's detail suggested Start session when nothing was due (that line is now hidden).
  - Worth knowing: new cards and Again ratings come back the same day (FSRS learning steps), so after a session "today" in the calendar can show cards while "0 due" is shown. That's expected: they join once their time comes.
  - Verify pass: fixed stale lobby figures after Back from the summary (reproduced: "3 due" after finishing those cards; now "0 due"), settled the appeal outcome before Next can be pressed (`appealOutcome`, unit-tested), moved shared date helpers to `src/shared/dates.ts`, and aligned spec wording and design with the code. Full flow rerun green.
- [x] 6.3 Update README's study section with the statistics, calendar and study-ahead behaviour; verify the described steps match the app

## Workflow follow-up

- Run `/opsx:verify` once implemented, then `/opsx:archive` to fold `study-stats` into the main specs and update `review-scheduling`.
