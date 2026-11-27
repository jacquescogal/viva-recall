# Design

## Context

Due cards are read by several repo queries: `dueCards` (study queue and study ahead), `dueCardStates` (the
daily-limit queue's card kinds), `deckStats` (per-deck due counts in the Library and the Study deck picker) and
`readySchedules` (study statistics' due count, maturity, the forecast and next-due counts). Each repeated the
`status = 'ready' AND due_at <= ?` filter by hand. `examCandidates` reads ready cards for exams. The rating
entry points in `StudyService` already refuse cards in archived decks.

## Goals / Non-Goals

**Goals:**
- Store suspension (with a reason) and burial per card, and expose them on `Card`.
- One definition of "studyable" and "effective due" shared by every due query, so they cannot drift.
- Main-process operations and IPC for suspend, unsuspend, bury and unbury.

**Non-Goals:**
- Any renderer control or badge (card page/Library and Study screen tasks follow).
- Leech detection and automatic suspension (a later task sets `suspended = 'leech'`).

## Decisions

- **Columns on `cards`** (migration 15): `suspended TEXT CHECK (suspended IN ('user','leech'))` and
  `buried_until TEXT` (an ISO instant). Keeping them on the card, not on `fsrs_cards`, means a schedule reset
  or replay never touches them and suspension keeps the schedule untouched.
- **Effective due date**: `CASE WHEN c.buried_until > f.due_at THEN c.buried_until ELSE f.due_at END`. ISO
  instants from `toISOString()` compare correctly as strings; a NULL burial makes the comparison NULL, so the
  schedule's due date is used. An expired burial needs no cleanup: it is earlier than now, so it never wins
  over a due date that matters. Burial is not cleared on rating.
- **Shared SQL fragments** in `repo.ts`: `STUDYABLE` (`c.status = 'ready' AND c.suspended IS NULL`),
  `EFFECTIVE_DUE` and `DUE_BY` (`STUDYABLE AND EFFECTIVE_DUE <= ?`). `dueCards`, `dueCardStates` and
  `deckStats` use `DUE_BY`; `readySchedules` uses `STUDYABLE` and returns `EFFECTIVE_DUE` as `due_at`, so the
  forecast, next-due and the statistics' due count (which filter `due_at <= now`) agree with the queue. Maturity
  has its own query (below).
  `dueCards` also returns and orders by the effective due date. A test checks `dueCards`, `dueCardStates`,
  `deckStats` and `readySchedules` agree on a mix of normal, suspended, buried and expired-burial cards.
- **Burial end**: `localDayStart(addDays(localDate(now, tz), 1), tz)`, so a bury at 15:00 local ends at the
  next local midnight. Study ahead to today uses the last millisecond of today as its cutoff, so a card buried
  today is excluded; ahead to tomorrow includes it.
- **Time zone and daylight saving**: the burial end uses the renderer's current fixed offset
  (`getTimezoneOffset()`), like every other local-date calculation in the app (forecast, daily limits, study
  ahead). On a day when daylight saving starts or ends before the next midnight, the burial can therefore end an
  hour before or after the true local midnight. This is accepted for consistency with the existing date handling.
- **Maturity keeps suspended cards**: `Repo.maturitySchedules` returns every ready card with its state, suspended
  or buried or not, and feeds the mature count and its 30-day trend. Suspending pauses study; it must not rewrite
  how many cards were mature on past days. The queue, forecast, next-due and due counts stay on the shared
  `STUDYABLE` / `DUE_BY` fragments.
- **Appeals and undo correct history**: an appeal that closes on a suspended card's mark still applies or replaces
  its rating and replays the schedule (no new suspension check in `AppealService`), and undo is allowed; both
  leave the card suspended. Only new ratings from study are refused.
- **Exams**: `examCandidates` adds `suspended IS NULL`; burial is ignored (human decision).
- **Refusing ratings**: `StudyService.assertCardStudyable` (used by manual rate, self rate and Easy upgrade)
  and `submit` also refuse suspended cards. Undo is not refused (see below).
- **Writes**: `Repo.setSuspended(ids, reason | null)` and `Repo.setBuried(ids, untilIso | null)` run in one
  transaction and throw (rolling back) if an id names no card, like `moveCards`. `CardService.suspend(ids, on)`,
  `bury(ids, tz)` and `unbury(ids)` call them and notify the renderer that cards changed. `CardService` gains an
  injectable clock for tests.
- **IPC**: `cards:suspend [ids(1..50000), boolean]`, `cards:bury [ids, tz]`, `cards:unbury [ids]`; each
  returns nothing.

## Risks / Trade-offs

- A burial that ended stays stored until the card is buried again or unburied; it is harmless but visible on
  `Card.buried_until` (the UI must compare it with now before showing "Buried").
- Ordering by effective due date puts a card whose burial just ended at the burial instant rather than its
  older due date; the difference is only within one day's queue.
