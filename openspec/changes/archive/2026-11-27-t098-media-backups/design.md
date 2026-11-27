# Design

## Context

`BackupService` writes each backup with SQLite's online backup into `backups/`, lists, prunes and restores them.
`MediaService` keeps images at `userData/media/<sha256>` with one `media` row each (migration 21) and sweeps
unreferenced old ones at start. The pre-migration backup is written by `openDatabase` before any service exists.
Every restore ends with `relaunch()` (app.relaunch + app.exit), so nothing the restore returns reaches the window.

## Goals / Non-Goals

**Goals:** images survive a restore even when the media folder or the sweep removed them; one copy per image no
matter how many backups list it; the existing guarantees (a backup failure never blocks, a failed restore never loses
data) hold unchanged.

**Non-Goals:** exporting backups with their images as one file; restoring images referenced by text but missing a
media row; re-hashing the live media folder.

## Decisions

- **Shared store `backups/media/<hash>`, not a folder per backup.** Backups share most images; content addressing
  makes the store a set, and pruning is "delete what no remaining backup lists". The backup stays a single `.db`
  file, so Restore from file… and Open backups folder keep working as before.
- **Hard link first, copy as fallback.** Media files are never changed in place (writes are temp + rename, the sweep
  only unlinks), so a link is as safe as a copy and costs no space. `linkSync` fails across devices or on file
  systems without links; then `copyFileSync`. Both go to a `.tmp-` name in the store and are renamed into place.
  A source is hashed before it enters the store (only new images, so the cost is bounded), so a damaged live file is
  never stored under a hash it doesn't have.
- **Read each backup's media table with a read-only open.** `SELECT hash FROM media` when the table exists; a file
  without it lists nothing. A backup that can't be read still lets the readable ones' images be copied in, but no store file is deleted in that pass (keeping too much is the safe side).
- **When the store is synced.** After each write, the new snapshot's images are stored. `prune()` (start-up and after
  each automatic backup) deletes the pruned backups, then syncs the store against every remaining backup: copies in
  what is missing (covers the pre-migration backup and heals an earlier failure) and deletes what is unlisted, plus
  `.tmp-` files older than an hour. Copy and delete failures are recorded with `recordFailure`.
- **Restore order.** copy to `.restoring` → `checkRestorable` → pre-restore backup (which also stores the current
  database's images) → place images → close → rename. Placing images happens after the safety backup so a refused
  restore changes nothing; it only adds files to the media folder (temp + rename), never deletes, so even if the
  rename later fails the live data is intact. For each hash: a regular file in the media folder counts as present;
  else a store file whose bytes match the hash is linked/copied in; else it is missing. An unexpected error placing
  one image counts it as missing and is logged.
- **The count survives the restart in a notice file.** `study.db.restore-notice.json` (`{ at, missingImages }`) is
  written after a successful rename when images were missing, and removed by any restore with none missing.
  `backup:list` returns it as `restoreNotice`; `backup:dismissRestoreNotice` deletes it. A notice file that does not
  parse is ignored. Writing it can fail without affecting the restore (logged).
- **The sweep after a restore needs no change.** A restored row keeps its old `created_at`, but the sweep skips every
  referenced hash before looking at the age, so referenced restored images are kept; only unreferenced old ones go,
  which is the intended behaviour. A test pins this.
- **UI.** The notice is a `.notice` paragraph in the Backups panel's status area with a Dismiss button. Dismissing
  removes the button, so focus moves to Back up now rather than dropping to the page.

## Risks / Trade-offs

- [The store grows with every image any kept backup lists] → it is pruned with the backups; manual and pre-restore
  backups are never pruned, so their images stay as long as they do.
- [Opening every backup at start costs time] → read-only opens of a handful of files, one indexed query each.
- [A hard link shares the inode with the live file] → nothing writes media files in place; the sweep only unlinks.
- [Notice file left behind by a crash between rename and relaunch] → harmless: it is the right count for the
  database that is now live.
