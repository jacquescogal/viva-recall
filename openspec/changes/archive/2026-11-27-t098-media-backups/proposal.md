# Proposal

## Why

Cards can now hold images, but a backup is only a copy of the study database: the images live in a separate
folder, so restoring a backup (or recovering after the media folder is lost) brings back cards whose images are
gone. Backups and restore should carry the images too, without turning each backup into a full copy of every image.

## What Changes

- Backups stay single SQLite files. A shared, content-addressed store `backups/media/<hash>` holds every image that
  any backup's media table lists. After each backup is written, the images it lists that the store lacks are copied
  in (hard-linked where the file system allows), each written completely or not at all.
- At start, the store is brought up to date for every listed backup (this covers the pre-migration backup, which is
  written before the backup service exists).
- After retention prunes backups, store files that no remaining backup lists are deleted. Each backup is read
  through a read-only open; if one cannot be read, nothing is deleted from the store.
- A failure to copy images into the store is logged and recorded like any other backup failure; the database
  snapshot is kept and the app keeps working.
- Restore: after the chosen file passes its checks and the safety backup is taken, and before the study database is
  replaced, every image in the restored file's media table is put into the live media folder, from the live folder
  itself or the store. Images found in neither are counted; the restore still goes ahead. Live media files are never
  deleted by a restore (the start-up sweep removes unreferenced ones later).
- After the restart, Settings › Backups shows "3 images in this backup could not be found" (singular for one) with a
  Dismiss button, until dismissed or replaced by the next restore.
- card-media: the orphan sweep requirement now names multiple-choice options and exam option snapshots (which the
  code already scans), and states that images restored with old added times are kept when referenced.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `data-backup`: images in backups (store, pruning, failures) and in restore (copy back, missing-image count shown in
  Settings).
- `card-media`: the orphan sweep requirement names multiple-choice options and exam option snapshots, and covers
  restored images.

## Impact

- `src/main/services/backup.ts` (store copy, store pruning, restore copy, restore notice), its tests.
- `src/main/context.ts` passes the media folder to the backup service.
- `src/shared/types.ts` (`RestoreNotice`, optional `BackupOverview.restoreNotice`), `src/shared/ipc.ts` and
  `src/main/ipc.ts` (`backup:dismissRestoreNotice`), additive only.
- `src/renderer/src/components/BackupsPanel.tsx` shows the notice with a keyboard-usable Dismiss button; its tests.
- `src/main/services/media.ts`: an exported helper to check a file's bytes against its hash (shared with backup).

## Assumptions

- The missing-image message has to survive the restart that every restore ends with, so it is kept in a small file
  next to the study database (`study.db.restore-notice.json`) and shown in Settings › Backups until dismissed.
  It is written only when at least one image is missing; a later restore with none missing removes an old one.
- A failure to copy images during a backup keeps the database snapshot (it is still a valid backup) and resolves
  the backup; the failure is recorded and shown as "Last backup problem". A manual backup still reports success.
- An image that is found but cannot be copied into the live folder during a restore counts as not found (logged);
  the restore still goes ahead, since the database itself is unaffected.
- Images in the store are checked against their hash before being copied back; a damaged store file counts as not
  found. Files already in the live folder are trusted (by name) without re-hashing, to keep restore fast.
- Only hashes in the restored file's media table are copied; a file without a media table (made before images
  existed) has no images.
