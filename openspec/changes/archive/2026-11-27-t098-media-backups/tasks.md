# Tasks

## 1. Backup image store

- [x] 1.1 `BackupService` gets `mediaDir`; after each write the snapshot's images are linked/copied into `backups/media` (hash-checked, temp + rename); a copy failure is recorded and the backup resolves. Tests: manual backup stores the image; unwritable store records the failure and keeps the backup
- [x] 1.2 `prune()` syncs the store with every remaining backup (copy missing, delete unlisted and old temp files, nothing deleted if a backup can't be read). Tests: shared image kept, lone image removed; unreadable backup deletes nothing; start-up fills the store for a pre-migration backup

## 2. Restore

- [x] 2.1 Restore places every image of the restored file's media table into the media folder from the live folder or the store, counts the missing ones, never deletes media files, and writes/clears the restore notice. Tests: media folder deleted then restored (AppContext relaunch shows the image); restore after the sweep removed the image; file from outside with three unknown images gives a notice of 3; other live images untouched; failed rename leaves no notice
- [x] 2.2 Sweep after restore: test that referenced restored rows with old `created_at` are kept and unreferenced ones removed; card-media sweep test for MCQ options and exam option snapshots

## 3. IPC and UI

- [x] 3.1 `RestoreNotice` type, `restoreNotice` in `backup:list`, `backup:dismissRestoreNotice` channel and handler; ipc test
- [x] 3.2 Backups panel shows "N images in this backup could not be found" (singular for one) with a keyboard-usable Dismiss that moves focus to Back up now; component tests

## 4. Verify

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t098-media-backups --strict` and `openspec validate --specs --strict` pass
