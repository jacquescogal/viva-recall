# Design

## Context

These are carry-overs from the reviews of the backup images work (store, prune, restore notice) and the model-text work (prompt note, self-marked image answers), plus two test gaps from the cloze-removal review. Each fix is small and stays inside its own module.

## Decisions

### Store copies are verified only against an intact live image
`storeImages` first checks that the media folder's file holds its hash. Only then does it look at the store file. If the store file is the same inode (a hard link, which is the usual case), it is the same bytes and is kept without a second read. Otherwise the store file is re-hashed and replaced through the existing temp-and-rename `placeImage`. If the live image isn't intact, the store copy is left alone: it may be the only good copy left.

### Per-file prune with an injectable remover
The store's delete loop wraps each file's `statSync`/`unlinkSync` in its own try. It counts failures and records one problem at the end. A `removeFile` option on `BackupServiceOptions` defaults to `unlinkSync`. Tests use it to make one delete throw, the same way `replaceFile` is used for restore. This is needed because tests run as a user that file permissions don't stop.

### Unreadable backup-named files
A private `scan()` reads the backups folder once. It returns the listed backups and the backup-named entries whose `statSync` threw. `list()` keeps its current output, the readable backups. `syncMediaStore` treats any unreadable entry like a backup whose media table can't be read: it still copies images in, but deletes nothing. Entries that stat fine but aren't regular files (a folder with a backup's name) are still not backups, as before.

### Referenced-only missing count
`media.ts` exports `referencedHashesIn(texts)`, the scan the media sweep already uses (`MediaService.referencedHashes` now calls it). Restore opens the staged file read-only, runs the existing `Repo.mediaReferenceTexts()` on it and counts only missing hashes in that set. Every listed image is still placed. If reading references throws, for example because an old schema lacks `exam_answers`, the count falls back to every missing listed image. This keeps the previous, safe-side behaviour.

### App-level restore notice
`App` fetches `backup:list` whenever the Library is shown (so a dismissal in Settings is picked up) and keeps the notice in state. No new IPC channel is added. It renders a `notice warn` banner with Dismiss as the first child of `<main>` while the route is the Library. It sets the app's polite announcement region once for each notice (the T-105 pattern). It never calls `setRoute` and never focuses anything on its own. Dismiss calls `backup:dismissRestoreNotice`, hides the banner and moves focus to the Library's `h1` with `landOn`, because the pressed button is removed.

### Prompt note variant
`modelText.ts` exports `MODEL_TEXT_READ_NOTE`, the image/maths description alone. `MODEL_TEXT_NOTE` is that plus the copy sentence, and its text is unchanged. So the generator, appeal and repair prompts and their versions are unchanged. Notes-to-cards and MCQ options switch to the read note, and their versions go to `notes-2026-11-28.1` and `mcq-2026-11-28.1`.

### Clearing automatic manual marking
`CardService.editText` reads the card first. If `manual_marking` is on, `status_reason === IMAGE_ANSWER_REASON` and the new answer has text beside its images, it calls `setManualMarking(cardId, false)` before the existing `enqueue`. The job then generates checks as for any card. A card whose answer is still image-only is self-marked again by the queue, as before.

### Prompt modules collected by glob
`prompts.test.ts` uses `import.meta.glob('./*.ts', { eager: true })` and drops `*.test.ts`. Version strings are recognised by export names ending in `_PROMPT_VERSION`. A new prompt module's exports then fail the "builds every exported prompt string" check until the test builds them. Typing comes from a reference to Vite's `importMeta.d.ts`, local to the test.

## Risks / Trade-offs

- Re-hashing store files costs a read per non-linked image on every backup and prune. Images are capped in size, and the hard-link shortcut skips the common case.
- The Library banner sits outside the Library component, so it adds one Tab stop before the Library's controls while it is shown.
