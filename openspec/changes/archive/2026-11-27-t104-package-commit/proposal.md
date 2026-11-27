# Proposal

## Why

A deck package (.apkg) can be read and planned, but nothing imports it yet. The import must bring the planned free
cards, decks, tags, suspension and images in at once, and bring each card's review history through the app's own
scheduler (a human decision), without ever letting a hostile package freeze or crash the main process. Reading,
image checks and planning still run on the caller's thread, and media reads can't be cancelled.

## What Changes

- Migration 22 rebuilds `review_log` so its `source` check also accepts `imported`, keeping every column, index and
  row.
- A pure `replayHistory` replays a package card's review log through the scheduler: answers only (manual
  reschedules and unknown entries skipped), scheduler-v1 learning answers mapped to the app's grades, in time order
  from an empty state, answer times capped. Deterministic.
- `CardService.importPackage` commits a prepared plan in one transaction, re-checked against the decks and questions
  stored now: decks, free cards (no notes, no siblings), tags and suspension; with history on, `imported` review-log
  entries (no mark) and the replayed schedule; with history off, new cards. Generation is queued per import mode as
  the text import does. Returns counts.
- Undo and Easy/appeal overrides refuse imported entries; statistics and leech status count them.
- A package import session runs in a worker thread: reading, image checks, planning and replay happen there, each
  with a time limit and cancellation; the session is closed (worker terminated, collection reader killed) on cancel.
- Media reads take an `AbortSignal`; image inspection has an overall time budget and still refuses any image over
  5 MB by its listed size before reading it. The images of the plan are read again and checked against their hash,
  then stored through `MediaService.add` before the transaction.
- `PackageImportService` and additive IPC channels (`packageImport:open|preview|commit|cancel|close`) for the
  import panel (T-105). No UI.
- Main-bundle chunks are emitted next to the entries so every `join(__dirname, …)` script path resolves in
  `out/main`; a build-output check and an e2e import through the built app prove it.
- Follow-ups from earlier reviews: a permanent error listener on the idle zstd worker; `decompressBounded` moved to
  test helpers.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-package-import`: committing an import, review history at import, images written at import, the import
  session off the main thread, bounded media reads.
- `review-scheduling`: replaying imported review history, and how imported review-log entries are treated.

## Impact

- `src/main/db/migrations.ts` (migration 22), `src/main/db/repo.ts` (bulk import writes), `src/main/domain/replay.ts`,
  `src/main/domain/scheduler.ts` (refusals), `src/main/services/cards.ts` (`importPackage`),
  `src/main/services/packageImport.ts`, `src/main/import/package/**` (session, worker, prepare, media signal),
  `src/shared/types.ts`, `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/main/context.ts`, `electron.vite.config.ts`,
  `src/main/testing/buildCollectionReader.ts`, `vitest.config.ts`, e2e (one import through the built app).

## Assumptions

- History is replayed only from the review log; a card with no replayable entries starts new even if the package
  gives it an interval (the log is the history the decision asks to keep).
- Scheduler-v1 learning and relearning answers map 1→Again, 2→Good, 3→Easy (the package's own meaning); review and
  filtered answers keep their button. Entries made before a scheduler upgrade can't be told apart and follow the
  collection's current version.
- Answer times are capped at 5 minutes; zero, negative or non-numeric times are "not timed".
- To keep the main-process transaction bounded, at most 250,000 imported review-log entries are written per import.
  Past that, each card's oldest entries are dropped (the newest kept overall); every card's schedule still comes
  from its full replayed history, and the first kept entry's state before is the replayed state at that point, so
  later replays stay consistent. The result reports how many entries were dropped.
- Leech status is derived from lapses, so imported lapses count at once; the import itself never auto-suspends a
  card as a leech.
- A cancelled or timed-out session operation closes the session; the panel opens the package again to continue.
- A deck the plan targets that was deleted meanwhile, or a changed deck retention or scheduling setting since the
  commit was prepared, refuses the import with a readable "try again" error; a new deck whose name now exists is
  used instead of created; a question added meanwhile makes its card a skipped duplicate.
- An image that no longer matches its checked hash refuses the whole import before anything is stored in the
  database.
