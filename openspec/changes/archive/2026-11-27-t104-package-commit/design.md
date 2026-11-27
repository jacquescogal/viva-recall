# Design

## Context

T-101/T-102 read a deck package (.apkg) into `PackageContents` (collection in a killable child process, every
Zstandard decode in a killable worker thread). T-103 checks its images (`inspectPackageMedia`) and plans flat free
cards (`buildPackagePlan`, R-040: no cloze, no reverse cards). Converting a hostile field is linear but slow
(~0.6 s per MB), and replaying FSRS costs ~18 µs per review, so a large package would keep the main process busy
for minutes if either ran there. SQLite writes, however, must happen in the main process on its one connection.

## Decisions

### Package import session in a worker thread

`PackageSession` (`src/main/import/package/session.ts`) owns one worker thread (`packageWorker.ts`, built as
`out/main/packageWorker.js`, overridden by `VR_PACKAGE_WORKER` in tests). The worker holds the read contents and the
image checks between calls, so re-planning never re-reads the package. Requests, one at a time:

- `open(path)`: `readPackage` then `inspectPackageMedia`, inside the worker (the collection reader child and the
  zstd worker are started from there).
- `plan(options, existing)`: `buildPackagePlan`; only the preview (`PackageImportPlan`) comes back.
- `prepare(options, existing, schedule)`: `buildPackagePlan` plus `preparePackageImport` (below); returns the cards
  to write, without the raw package review entries.
- `readImage(image)`: reads one planned image again (see below) and transfers its bytes.

Each request has a time limit (open 10 min, plan/prepare 3 min, image reads the commit's media budget) and an
`AbortSignal`. On cancel or timeout the request rejects at once (`cancelled`, or `unsupported` "takes too long to
prepare"), the worker is told to abort (its own `AbortController` kills the collection reader and the zstd worker
through the signals T-101/T-102 already take) and, after a 1 s grace, terminated; the collection reader's pid, which
the worker reports, is killed too if it is still running. A cancelled or timed-out session is closed: the caller
opens the package again. A worker crash or out-of-memory rejects pending requests with a readable `PackageError`
(`too_large` for memory, else `damaged`).

### Preparing the commit (`prepare.ts`, runs in the worker)

For each planned card, the FSRS parameters are the global settings with the retention of its target deck: the
caller sends every existing deck's effective retention override; a new deck inherits its parent's. With history on,
`replayHistory` runs per card. If the total replayed entries pass `PACKAGE_IMPORT_MAX_REVIEWS` (250,000), entries are
ranked newest first (ties: later in the card first) and only the first 250,000 are kept, so each card keeps a suffix
of its history. A card's history is sent as JSON strings: `states[0]` is the state before its first kept entry,
`states[i + 1]` the state after entry `i`, plus ratings, times and answer times, and the final state and due date.
The main process writes those strings as they are (validating ratings, times and durations cheaply), so it never
stringifies states either.

### Transaction (`CardService.importPackage`, main)

Inside one `repo.tx`:

1. Current decks and questions are read. A card's existing target deck must still exist, else the import is refused
   ("…changed while the import was being prepared, try again"); a new deck's levels are matched by name under their
   parent and created only if missing (each once); the parent must still exist.
2. A question already in the final deck (`questionKey`), or imported earlier in this commit, is skipped as a
   duplicate.
3. Each card is inserted (`Repo.insertImportedCard`, no re-read per card); manual mode saves it ready and manually
   marked, generate mode queued.
4. With history on and a prepared history, its retention must equal the final deck's effective retention, and the
   global scheduling settings must equal the ones prepared with; else refused as changed. Then its `imported`
   entries (no mark) and its schedule are written. Otherwise, in manual mode, `ensureScheduled` (new, due now).
5. Tags are written grouped by identical list; suspended cards are suspended as `'user'` in one call.

Generation is queued after the commit (`enqueueMany`), else one `onChange(null)`. Nothing in the transaction awaits,
so other main-process work can't interleave and a throw rolls everything back. Its cost is bounded: at most 50,000
cards and 250,000 log entries (~15 µs per entry measured, a few seconds at worst), with every statement prepared
once.

### Images

The plan's images are already hashed. Before the transaction the service reads each through the session: the worker
finds the media by index, refuses it if its listed size is over 5 MB or differs from the checked size before reading
it, reads it (with the signal) and checks its SHA-256 equals the planned hash. The main process stores it through
`MediaService.add` and checks the returned hash. Images written before a failed transaction are unreferenced and,
after the 24-hour grace, removed by the media sweep.

### Bounded media reads

`PackageMedia.read({ signal })`: the older format checks the signal between zip chunks; the newer format passes it to
the zstd decode. `inspectPackageMedia` takes `budgetMs` (default `mediaBudgetMs(total listed bytes of the media)`:
30 s plus 1 s per 8 MB, at most 10 min) and refuses past it with "its images take too long to read"; it already
refused an image over 5 MB by its listed size before reading it.

### Replay (`src/main/domain/replay.ts`)

Pure. Keeps entries with ease 1-4 and type 0-3 and a valid time; sorts by time (stable); for scheduler version 1,
learning and relearning (types 0, 2) eases 2 and 3 become 3 and 4. Starts from `emptyState(first time)` and steps
with `scheduler.step` (fuzz seeded by state and time, so deterministic). Answer time: a positive whole number of ms
capped at 300,000, else null.

### Imported entries elsewhere

`RatingSource` gains `'imported'`. `Scheduler.undo` and `Scheduler.override` (Easy upgrade, appeal override) refuse
imported entries; appeals reach the log only through marks, which imported entries never have. Statistics queries
filter by superseded/undone only, so they count imported entries; leech status is derived from the card's lapses.

### Migration 22

`review_log` is rebuilt from its current definition in `sqlite_master` (as migration 10 does for `marks`): the
`source` CHECK list gains `'imported'`, every column (including ones added later) is copied, the table is swapped
and its indexes recreated. The runner turns foreign keys off; the self-reference `superseded_by` still names
`review_log`.

### IPC and service

`PackageImportService` keeps at most one session (opening another closes the previous) and the controllers of
in-flight calls. Channels: `packageImport:open` (main shows the file dialog; the renderer never sends a path),
`packageImport:preview` (options), `packageImport:commit` (options, `{ history, mode }`),
`packageImport:cancel`, `packageImport:close`. All additive.

### Build output

electron-vite emits shared code into `out/main/chunks/`, where `__dirname` is not `out/main`, so a script path built
there (`zstdWorker.js`, `collectionReader.js`, `packageWorker.js`) would miss. Main chunks are now emitted next to the
entries (`chunkFileNames: '[name]-[hash].js'`). `scripts/check-main-build.mjs` (run by `npm run e2e` after the build)
checks that every main file naming one of those scripts sits in `out/main` and that each script exists; the e2e run
also opens, previews and commits a small package through the built app's IPC.

### Follow-ups from earlier reviews

- `ZstdDecoder.start()` adds a permanent no-op `error` listener, so an idle worker's error is never unhandled.
- `decompressBounded` moves to `testing/zstd.ts`; `BoundedZstdOptions.checkAborted` is documented as a test hook.
  The T-102 design's "decompressBounded (media list, media files)" is out of date: the app decodes them in the zstd
  worker through `ZstdDecoder.decodeBytes`; `decompressBounded` is test-only.

## Risks / Trade-offs

- A commit freezes the main process for its transaction (seconds at the caps). Chunking across event-loop turns
  would let other writes join the transaction, losing atomicity; a second connection in a worker would block main
  writes on the lock instead. Bounded single transaction chosen.
- Dropping the oldest entries past the cap loses some old history for very large collections, but never the
  schedule.
- Closing the session on any cancel costs a re-read; it keeps the rule simple and guarantees nothing keeps running.
