# Design

## Context

T-068 added `BackupService` (`ctx.backups`) with `list`, `create`, `pathOf`, `whenIdle`, `stop`, `lastFailure` and retention, plus a synchronous pre-migration backup in `openDatabase`. There is no IPC for backups yet. The live database is one better-sqlite3 connection in WAL mode, shared by every service. Settings is `SetupScreen` in `settings` mode; config is saved as one object with Save settings.

## Goals / Non-Goals

**Goals:** a safe restore that can't leave a half-replaced or unopenable database; a Backups section that works from the keyboard; the T-068 carry-overs.

**Non-Goals:** restoring without a restart (every service holds the connection); choosing a different backups folder; scheduling options beyond keep-days.

## Decisions

- **Check a private copy, then rename it into place.** The source (and its `-wal`, if any) is copied to `study.db.restoring` next to the live file. Only that copy is opened, so the backup itself never gets a connection or side files. It is checked (`PRAGMA integrity_check`, `schema_migrations` and core tables present, max migration id ≤ the newest in `MIGRATIONS`) and closed, which checkpoints and removes its `-wal`/`-shm`; any left are deleted. Then: pre-restore backup → stop the hourly timer → close the live db → delete `study.db-wal`/`-shm` → `rename` the copy over `study.db` (atomic on one filesystem) → relaunch. Alternative: copy straight over `study.db` — rejected, a crash mid-copy would leave a torn database.
- **Restore runs on the service's serial chain**, so it never overlaps a backup being written; the pre-restore copy uses the internal writer (calling `create` would wait on itself).
- **Relaunch is injected** (`relaunch` option on the service and `AppContext`): production passes `app.relaunch(); app.exit(0)` (`exit` skips `before-quit`, so no quit backup runs on a closed db); tests pass a counter. If the rename fails after the live db is closed, the app still relaunches (the old file is intact) and the error is rethrown.
- **Older backups** need nothing new: after the restart `openDatabase` sees pending migrations and writes a pre-migration backup first.
- **IPC**: `backup:list` → `{ backups, lastFailure }`; `backup:create` → manual backup; `backup:restore [name]` (name checked by `pathOf`); `backup:pickFile` opens a `.db` open dialog and remembers the path in main, returning its name, size and modified time; `backup:restoreFile` restores the remembered path; `backup:openFolder` creates and opens the folder. `buildHandlers` gets an optional host (`openPath`) so e2e records the path instead of opening it.
- **Naming helpers** (`localDay`, `backupFileName`, `freshBackupPath`, `parseBackupName`) move to `src/main/db/backup-names.ts`, so `connection.ts` no longer imports from `services/`.
- **Temp cleanup** runs in `startDaily` (startup, nothing queued yet) rather than every prune, so it can never delete a `.tmp` a running backup is writing.
- **Quit flag**: after the quit backup, `app.quit()` is called again; if the app is still running 5 s later (a cancelled quit), the flag is reset and the hourly check restarts, so the next quit takes a backup again.
- **UI**: `BackupsPanel` is its own component, rendered after "What leaves your machine". The keep-days field is controlled by `SetupScreen` (part of `cfg`). Restore uses `Dialog` with Cancel first in the DOM so it gets the initial focus; the opener (the row's Restore… button) gets focus back on close. Busy buttons use `aria-disabled` and keep focus.

## Risks / Trade-offs

- [The generation queue may be mid-write when the db closes] → the restore closes and exits in one tick; the queue's next statement would fail but the process is gone.
- [A file from another app that happens to have the same table names] → accepted; integrity and migration checks still apply, and a safety backup exists.
- [Large databases copy synchronously] → acceptable for a user-initiated restore; the app restarts right after.
