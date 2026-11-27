# Proposal

## Why

All study history lives in one SQLite file in the user-data folder. A bad migration, a crash mid-write or an accidental bulk delete can lose months of reviews with no way back. The app should keep recent, consistent copies of that file automatically so that a restore (the next task) has something to restore from.

## What Changes

- A backup engine in the main process writes consistent snapshots of the study database to `<userData>/backups/` as `study-<YYYYMMDD-HHMMSS>-<kind>.db`, where kind is `daily`, `quit`, `manual`, `pre-migration` or `pre-restore`. Each file is written under a temporary name and renamed into place, so a half-written file never looks like a backup.
- A daily backup is taken when the app starts if none exists for today's local date, and the check repeats every hour while the app stays open.
- When the app quits, a `quit` backup is taken (bounded to 10 seconds) and replaces today's automatic backup. A failure or timeout is logged and never stops the app from quitting.
- Before pending database migrations run on an existing database file, a `pre-migration` snapshot of the unmigrated file is written.
- Retention: one automatic (daily or quit) backup per local day for the most recent `backups.keepDays` days that have backups (new setting, default 7, range 1–60); the newest 3 pre-migration backups; manual and pre-restore backups are never pruned.
- The engine exposes list (name, kind, creation time, size; newest first), create(kind) and prune, and records the last failure so a later screen can surface it.
- Backup failures are logged and never block the app from opening.

## Capabilities

### New Capabilities
- `data-backup`: automatic and on-demand snapshots of the study database, when they are taken, how they are named and how long they are kept.

### Modified Capabilities
- None.

## Impact

- New `src/main/services/backup.ts` (+ tests).
- `src/main/db/connection.ts`: `openDatabase` takes an optional options object with a backups directory and writes a pre-migration snapshot before migrating. The migration runner and migration ids are unchanged.
- `src/main/context.ts`: builds the backup service and starts the daily schedule in `start()`.
- `src/main/index.ts`: passes `<userData>/backups`, runs the quit backup on `before-quit`.
- `src/main/config.ts`, `src/shared/ipc.ts`, `src/shared/types.ts`: new `backups.keepDays` setting; new `BackupKind` / `BackupInfo` shared types for the restore task.
- No new dependencies. E2E runs keep backups inside their temporary user-data folder.

## Assumptions

- "Last N days" means the N most recent local days that have an automatic backup, not a calendar window, so a long break from the app never deletes every automatic backup.
- A quit backup replaces today's automatic slot by being the newest automatic backup of the day; prune then removes the older daily one.
- `backups` is optional in the shared `AppConfig` type (always filled in by the config store), so existing callers that build a config object keep compiling; the settings UI for it is out of scope.
- Two backups of the same kind in the same second get a `-2`, `-3`… suffix instead of overwriting each other.
- IPC channels for listing, creating and restoring backups are left to the restore task (T-069), which owns the UI that needs them.
