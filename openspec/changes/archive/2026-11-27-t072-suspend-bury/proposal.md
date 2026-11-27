# Proposal

## Why

Learners need to take a card out of study without deleting it: either for good until they decide otherwise
(suspend), or just for the rest of today (bury). Today the only way to stop a card coming up is to delete it,
move it to an archived deck, or keep rating it. This change adds suspension and burial to the data model and
makes every queue and count honour them, so the card page, Library and Study screen can offer the controls
next.

## What Changes

- Migration 15 `card_suspend_bury`: cards gain `suspended` (NULL, `'user'` or `'leech'`: why the card is
  suspended) and `buried_until` (NULL or the instant burial ends: the start of the next local day).
- Cards returned over IPC carry `suspended` and `buried_until`.
- A suspended card is never queued, counted as due, forecast, rated, or put in an exam. Unsuspending it
  restores it with the schedule it had.
- A buried card is not due until its burial ends: it is left out of today's queue and due counts, and the
  forecast counts it on the day its burial ends (or its due day, if later). It stays eligible for exams.
- The due-card filter is built in one place and shared by the study queue, the daily-limit queue, deck due
  counts, study statistics, study ahead and the forecast, so they always agree.
- New IPC channels `cards:suspend`, `cards:bury` and `cards:unbury`.
- Rating a suspended card (submit, manual rating, self rating, Easy upgrade) is refused; undo and appeal
  corrections still apply. Maturity statistics keep suspended cards.

## Capabilities

### New Capabilities
- `card-suspension`: suspending, unsuspending, burying and unburying cards, and how suspended and buried cards
  are treated by every queue, count, forecast and exam.

### Modified Capabilities
- `review-scheduling`: the **Due queue** requirement leaves out suspended and buried cards.
- `study-stats`: due counts and the forecast leave suspended cards out; maturity keeps them.
- `exam-mode`: **Which cards an exam can use** leaves out suspended cards (buried cards stay eligible).

## Impact

- `src/main/db/migrations.ts` (migration 15), `src/main/db/repo.ts` (shared due filter, card mapping,
  `setSuspended`, `setBuried`, exam candidates), `src/main/services/cards.ts` (suspend, bury, unbury),
  `src/main/services/study.ts` (refuse suspended cards), `src/main/ipc.ts`, `src/shared/ipc.ts`,
  `src/shared/types.ts`, renderer test fixtures.
- No renderer UI: the card page and Library controls (T-073) and Study controls (T-074) build on these channels.

## Assumptions

- The suspension reason values are `'user'` (suspended by the learner) and `'leech'` (reserved for automatic
  leech suspension, added later), as the task description and the leech task use `'user'`.
- Suspending a card that is already suspended for being a leech records it as suspended by the learner, so a
  later automatic leech check does not lift a suspension the learner chose.
- Unsuspending clears either reason; burial and suspension are independent (unsuspending a card that is still
  buried leaves it buried until its burial ends).
- Burying sets the burial end to the start of the next local day for the caller's current time zone offset, even
  if the card is not due today; on a daylight-saving change day it can be an hour off, as elsewhere in the app.
- A buried card can still be rated (for example in a study-ahead session to tomorrow); only suspended cards are
  refused. Undo of a suspended card's earlier rating is not refused, since it does not queue the card.
- Each of the three channels refuses the whole request, changing nothing, if any id names no card (as moving
  cards does).
