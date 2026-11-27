# Design

## Context

The database is opened synchronously in `openDatabase` (`src/main/db/connection.ts`) from the `AppContext` constructor, and migrations run immediately. Everything else in the main process is wired by `AppContext`; `src/main/index.ts` owns the Electron lifecycle. E2E runs move `userData` into a temp folder before `ready`, so anything under `userData` stays there.

## Goals / Non-Goals

**Goals:** a small, testable backup engine (`BackupService`) that the restore task can extend; automatic daily / quit / pre-migration snapshots; retention; failures logged, never fatal.

**Non-Goals:** restore, IPC channels and UI (T-069); a settings control for `keepDays`; compression or off-machine copies.

## Decisions

- **Online backup API for normal backups.** `create(kind)` uses better-sqlite3's async `db.backup(tmp)`, which copies pages in steps and yields to the event loop, so the main process stays responsive and the snapshot is consistent even under WAL. Alternative `VACUUM INTO` is synchronous and would block the main thread for large files.
- **`VACUUM INTO` for pre-migration.** Opening is synchronous (the constructor needs the migrated DB), so the pre-migration copy uses `VACUUM INTO '<tmp>'` then rename. It runs only when the file existed and some `MIGRATIONS` id is missing from `schema_migrations`, which is rare. The migration runner itself is untouched, so parallel tasks adding migrations need no coordination beyond their ids.
- **Temp + rename.** Every backup writes `<name>.tmp` and renames it; `list()` only matches `study-YYYYMMDD-HHMMSS-<kind>(-N)?.db`, so a crash mid-write leaves nothing that looks like a backup. Failed writes unlink the temp file.
- **Metadata from the file name.** Kind and creation time come from the name (local time), size from `stat`. No index file or table to get out of sync; a restore that replaces the database cannot lose backup records.
- **Retention as a pure plan.** `planPrune(entries, keepDays)` returns names to delete: group automatic entries by local day, keep the newest per day for the newest `keepDays` days, keep the newest 3 pre-migration, never touch manual / pre-restore. Quit "replaces today's slot" simply by being newest that day. Prune runs after every automatic backup and at startup.
- **Serialised work.** `create` calls are chained on one promise so a quit backup never overlaps the hourly check; `whenIdle()` exposes the chain for tests and quit.
- **Failures.** Every automatic path catches, logs with `console.error`, and stores `lastFailure {at, message}` on the service. `openDatabase` reports a pre-migration failure through an optional `onBackupError` callback, which `AppContext` forwards to the service.
- **Clock and timer injection.** The service takes `now: () => Date`; the hourly timer is `setInterval(..).unref()` and is stopped on quit.
- **Config.** `backups.keepDays` in `DEFAULT_CONFIG`, clamped 1–60 by `ConfigStore.get()`; the zod schema makes it optional so older renderer payloads stay valid, and `ConfigStore.save` keeps the stored value when a payload omits it.

## Risks / Trade-offs

- [Pre-migration copy blocks startup for a large DB] → only on the launch that applies a migration; the alternative is migrating without a copy.
- [Quit delay] → bounded to 10 s; online backup of a typical study DB takes milliseconds.
- [Backups double disk use] → retention caps automatic copies at keepDays + 3 pre-migration.
- [Local-time names and DST] → names can repeat inside a DST fall-back hour; the `-N` suffix avoids overwriting.
