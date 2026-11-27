# Proposal: sibling burying, one card per note per day

## Why

Cards of the same note (a reverse pair, or the gaps of a cloze note) give each other away: answering one direction
right after the other tests short-term memory, not recall. Studying at most one card of a note per day keeps each
review honest, and the note model (T-086) now tells us which cards are siblings.

## What Changes

- Study queues hold at most one card per note: of a note's due cards, only the earliest due (ties broken by the
  lower ordinal) is queued. This applies to today's limited queue, study-ahead queues and queues with limits
  ignored. In the limited queue the others are dropped before the daily limits apply, so they use no allowance and
  are not counted as held back; the lobby's "to study today" count follows the queue.
- Every new study rating (an automatically marked answer, a multiple-choice answer, a manual rating or a self
  rating) buries the card's ready, unsuspended siblings that are due before the next local day starts, until that
  start. The Easy upgrade replaces a rating and buries nothing more. Always on; there is no setting.
- A card records which rating buried it (migration 20, `buried_by_log`). Undoing that rating unburies exactly those
  siblings; a manual bury or unbury clears the record, so a card the learner buried by hand stays buried.
- `study:submit`, `study:manualRate` and `study:selfRate` take an optional trailing timezone offset (as
  `cards:bury` does; 0 when omitted). The Study screen sends it. Rating results report `buriedSiblings`.
- Card rows read their note's kind in the same query (no per-card lookup).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-notes`: new requirements for one card per note in study queues, sibling burying on rating, and undo.
- `daily-limits`: the limited queue, unlimited queues and held-back counts leave deferred siblings out.

## Impact

- `src/main/db/migrations.ts` (migration 20), `src/main/db/repo.ts` (`setBuried` records the burying rating,
  sibling lookup, note kind in card SELECTs).
- `src/main/services/study.ts` (queue filter, burying on rating, undo), `src/main/services/cards.ts` (manual
  bury/unbury clear the record through `setBuried`).
- `src/shared/ipc.ts`, `src/main/ipc.ts` (optional tz), `src/renderer/src/screens/Study.tsx` (sends tz).
- Tests in `src/main/services/suspension.test.ts` and `src/main/services/study.test.ts`.

## Assumptions

- **"Due today" means an effective due date before the next local day start** (the moment a manual burial would
  end). A sibling already buried until then is not due before it, so a rating never takes over a manual burial and
  undo leaves it alone.
- **Burying uses the study service's clock and the rating's tz** (0 when omitted), the same next-day start that
  `cards:bury` uses.
- **The Easy upgrade keeps the siblings buried by the rating it replaces**: their record moves to the replacement
  rating, so undoing the upgraded rating still unburies them.
- **A sibling not yet ready or without a schedule is never buried**; only cards that could be studied are.
- **Unsure answers bury nothing until they are rated**: a marked answer without a rating (unsure) reports no
  buried siblings; the later self rating buries them.
- **The due count in the lobby stays the plain due count**, as other due counts are not limited; only the
  "to study today" count and held-back counts follow the one-per-note queue.
