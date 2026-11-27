# Tasks

## 1. Backup engine

- [x] 1.1 Add `BackupKind` / `BackupInfo` shared types and `backups.keepDays` (default 7, clamped 1–60) to the config defaults, zod schema and `ConfigStore.get()`; verify with `src/main/config.test.ts`
- [x] 1.2 Implement `BackupService` (create via online backup with temp + rename, list, planPrune/prune, ensureDaily, hourly schedule, lastFailure) in `src/main/services/backup.ts`; verify with `src/main/services/backup.test.ts` (consistent copy, listing, 9-day retention, pre-migration keep 3, same-day daily, quit replaces daily)

## 2. Wiring

- [x] 2.1 `openDatabase` writes a pre-migration `VACUUM INTO` snapshot when an existing file has pending migrations; verify with tests for pending, nothing pending, new file and unwritable backups dir
- [x] 2.2 `AppContext` builds the service with `<userData>/backups`, starts the daily schedule in `start()`; verify with a context test (one daily backup on first start, none on second start the same day)
- [x] 2.3 `index.ts` passes the backups dir and takes a bounded quit backup on `before-quit`; verify with typecheck and `npm run e2e` (backups stay in the temp user-data dir)

## 3. Checks

- [x] 3.1 `openspec validate t068-auto-backups --strict`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` all pass
