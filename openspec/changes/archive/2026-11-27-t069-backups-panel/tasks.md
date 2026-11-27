# Tasks

## 1. Engine

- [x] 1.1 Move backup naming helpers to `src/main/db/backup-names.ts`, update imports, drop the stray blank line in backup.test.ts; verify tests pass
- [x] 1.2 Add `BackupService.restore(file)` with the private-copy checks, pre-restore backup, swap, side-file cleanup and injected relaunch; verify service tests (valid restore, corrupt file, newer version, older backup migrated on reopen)
- [x] 1.3 Delete stale `.tmp` files in `startDaily`, add a backupOnQuit test with an unwritable backups path, and reset the quit flag in index.ts when a quit does not go through; verify tests

## 2. IPC

- [x] 2.1 Add `backup:list/create/restore/pickFile/restoreFile/openFolder` channels, shared types and handlers (host `openPath`, e2e guard); verify ipc handler tests

## 3. Settings panel

- [x] 3.1 Build `BackupsPanel` (list, Back up now, keep-days, Restore… dialog, Restore from file…, Open folder, failure status) and render it in Settings only; verify BackupsPanel and Setup tests
- [x] 3.2 Update e2e: Settings Tab walk, Back up now / restore dialog / Esc / open-folder checks, `settings-backups` screenshot in both themes; verify `npm run e2e` and read the screenshots

## 4. Verification follow-ups

- [x] 4.1 Test the failed-safety-backup and failed-swap paths of restore, and remove a leftover `study.db.restoring` (+ side files) at startup; verify backup tests
- [x] 4.2 In e2e, record relaunch and answer file picks as cancelled (no native dialog, no restart); verify e2e probe test and e2e checks
- [x] 4.3 Lock the restore dialog while restoring and show the Back up now outcome visibly; verify BackupsPanel tests

## 5. Checks

- [x] 5.1 Run `openspec validate t069-backups-panel --strict`, `npm test`, `npm run typecheck`, `npm run lint`
