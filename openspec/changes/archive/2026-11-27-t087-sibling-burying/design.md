# Design: sibling burying

## Context

Notes (T-086) link sibling cards through `cards.note_id`/`note_ord`. Burying (S-019) stores `cards.buried_until`;
`EFFECTIVE_DUE` (later of the schedule and the burial) and `DUE_BY` in `repo.ts` already keep buried cards out of
every queue and due count. `todayQueue` feeds both the study queue and the lobby statistics, so a filter there keeps
"to study today" and held-back counts in step with the queue.

## Goals / Non-Goals

**Goals:** one card per note in every study queue; ratings bury due siblings until the next local day; undo
reverses exactly that; no new setting.

**Non-Goals:** renderer changes beyond sending tz; exams (already one card per note since T-086); changing due
counts, forecasts or `deckStats` (deferred siblings are still due, as other due counts are not limited).

## Decisions

- **Queue filter in `study.ts` (`onePerNote`)** applied to `repo.dueCards` output in `todayQueue` before `admit()`,
  and in `StudyService.due` for study-ahead and `ignoreLimits`. Kept: per note, the minimum by (due date, ord);
  order of the remaining list is unchanged. Alternative: a SQL window function in `dueCards` — rejected because
  `dueCards` is shared with other callers that want every due card, and JS keeps the order rules readable.
- **Burying reuses `setBuried`**, which gains an optional `byLog` (default null) and always writes
  `buried_by_log`. So `CardService.bury/unbury` clear the record with no change of their own, and the rating sets
  it to its log id. Migration 20 adds the plain `buried_by_log TEXT` column (no foreign key; a dangling id after a
  card deletion only ever matches nothing).
- **Sibling lookup in SQL with the shared fragments**: `repo.dueSiblingIds(cardId, beforeIso)` joins the rated card
  to its siblings aliased `c` so `STUDYABLE` and `EFFECTIVE_DUE` apply as is: ready, unsuspended,
  `EFFECTIVE_DUE < next day start`. A card already buried until that start is not "due before" it, so a rating
  never takes over a manual burial.
- **Atomic rating + burial**: `StudyService.rated` runs the scheduler's apply and the burial in one `repo.tx`
  (nested transactions become savepoints). Undo runs `scheduler.undo` and the unbury (`repo.cardsBuriedBy(logId)`
  then `setBuried(ids, null)`) in one transaction.
- **Easy upgrade** moves `buried_by_log` from the replaced log to the replacement (`repo.moveBuriedBy`), in the same
  transaction as the override, because the Study screen's undo then targets the replacement id.
- **Next day start** = `localDayStart(addDays(localDate(now, tz), 1), tz)`, the same as `CardService.bury`, with the
  study service's clock.
- **Note kind in the SELECT**: a `noteKindOf('c')` subquery beside `tagsOf('c')` in every Card-producing SELECT;
  `card()` maps `note_kind` and drops `buried_by_log` (internal), and `noteKindStmt` goes.

## Risks / Trade-offs

- [A sibling buried by a rating then rated directly from a card page is still buried] → ratings of buried cards
  are already allowed; the burial just ends at the next day.
- [Undo after the burial has already ended clears an expired `buried_until`] → harmless: an ended burial no longer
  affects due dates.

## Migration Plan

Migration 20 only adds a nullable column; existing burials have no record and behave as manual ones.
