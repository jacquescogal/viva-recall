# Tasks

- [x] 1. Migration 22 rebuilds `review_log` to accept source `imported`; `RatingSource` gains it; tests on a database at migration 21
- [x] 2. `replayHistory` in `src/main/domain/replay.ts` with tests; `Scheduler.undo`/`override` refuse imported entries
- [x] 3. `PackageMedia.read({ signal })`, media budget in `inspectPackageMedia`, planned image re-read; zstd decoder error listener; `decompressBounded` to testing
- [x] 4. `preparePackageImport` (params per deck, replay, entry cap) with tests
- [x] 5. Package session worker (`packageWorker.ts`, `session.ts`) with time limits and cancel; build entry, test bundle, chunk placement
- [x] 6. `Repo` bulk import writes and `CardService.importPackage` transaction with tests (history on/off, failure, changed data, modes)
- [x] 7. `PackageImportService`, IPC channels, context wiring, with tests
- [x] 8. Build-output check and e2e import through the built app
