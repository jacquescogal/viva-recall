# Proposal: Backups panel in Settings with Back up now and Restore

## Why

The app now writes backups of the study database on its own (daily, on quit, before migrations), but the user can neither see them nor get their data back from one. A backup that can't be restored doesn't protect anything, so Settings needs a place to list backups, take one on demand and restore one safely.

## What Changes

- A **Backups** section in Settings (not in the first-run wizard): the list of backups (date, kind, size, newest first), **Back up now**, **Restore…** on each row, **Restore from file…**, **Open backups folder**, the "Keep daily backups for N days" setting (saved with Save settings) and the most recent backup failure, announced as a status.
- Restoring asks for confirmation in a modal dialog that names the backup's date, warns that changes made since then are replaced, says a safety backup is taken first, and has Cancel focused. Esc cancels and focus returns to the button that opened it.
- Restore in the main process: the chosen file is checked on a private copy (integrity check, core tables present, not made by a newer version); a `pre-restore` backup of the current data is taken; the live database is closed and replaced by the checked copy, with no `-wal`/`-shm` side files left; then the app restarts. A refused file leaves the study data untouched.
- A restored backup from an older app version is migrated (with a pre-migration backup) when the restarted app opens it.
- Leftover temporary backup files from an interrupted backup are removed when the app starts.
- Carry-overs from the backup engine: backup naming helpers move to a database-level module; a quit that does not go through no longer stops later quit backups.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `data-backup`: adds restoring a backup (checks, safety backup, swap, restart), migrating a restored older backup, and cleaning leftover temporary files at startup.
- `setup-wizard`: adds the Backups section of Settings, its restore confirmation and the backup failure status.
- `keyboard-navigation`: adds the Backups controls to the Settings Tab order and the restore dialog's focus rules (additive requirement specific to this feature, as the sprint brief allows).

## Impact

- Main: `src/main/services/backup.ts` (restore, temp cleanup), new `src/main/db/backup-names.ts`, `src/main/db/connection.ts`, `src/main/context.ts`, `src/main/ipc.ts`, `src/main/index.ts`, `src/main/e2e/run.ts` (open-folder guard).
- Shared: new `backup:*` IPC channels in `src/shared/ipc.ts`; `BackupFailure`, `BackupOverview`, `PickedBackupFile` in `src/shared/types.ts`.
- Renderer: new `src/renderer/src/components/BackupsPanel.tsx`, `src/renderer/src/screens/Setup.tsx`, `styles.css` (own section).
- E2E: Settings Tab walk, Back up now / Restore dialog checks, a `settings-backups` screenshot per theme.

## Assumptions

- **Restore from file is two IPC calls** (`backup:pickFile`, then `backup:restoreFile`) rather than one: the confirmation dialog has to name the file before anything is replaced, and main remembers the picked path so the renderer never sends a file path.
- **The keep-days field is saved with Save settings**, like the other configuration fields; Back up now, Restore and Open backups folder act at once.
- **The Backups section sits after "What leaves your machine", just before Save settings**, so the field Save settings saves is next to it.
- **Open backups folder in e2e** records the path for the runner instead of opening it.
- **A refused restore takes no safety backup**: the checks run before anything is written.
