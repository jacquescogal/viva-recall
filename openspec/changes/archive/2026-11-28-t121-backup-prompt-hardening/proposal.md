# Proposal

## Why

Reviews of the backup images and model-text work left several small gaps. The image store trusts any file with the right name, so a damaged copy is kept for good. One file that can't be deleted or stat'd stops the store prune part-way. A backup whose file can't be stat'd is skipped silently, so the prune may delete images it lists. The missing-image count includes images no card uses. The notice only shows in Settings. On the prompt side, notes-to-cards and multiple-choice options are told to copy `[Image: …]` descriptions, but their output never gets images back. A card self-marked because its answer was only an image stays self-marked after text is added. Two test gaps from the previous review are also closed here.

## What Changes

- Backup image store: when the live image is intact, the store copy is re-hashed and replaced if its bytes don't match.
- Store prune: each file is stat'd and deleted on its own. A failure is recorded, and the other files are still processed.
- Store prune: a backup-named file that can't be read (even stat'd) counts as an unreadable backup, so nothing is deleted from the store.
- Restore: the missing-image count includes only images the restored file's cards or exam answers reference. All listed images are still placed.
- Restore notice: it is also shown on the Library, the screen the app opens on, with a Dismiss button. It is announced politely, never takes focus and never navigates.
- Prompts: notes-to-cards and multiple-choice options get a variant of the image/maths note without the "copy [Image: …] exactly" sentence. Both prompt versions are bumped. Prompts whose rewrites get images back keep the full note.
- Cards: editing the answer of a card that was auto-switched to manual marking (reason "This answer is an image, so you mark it yourself") so it has text again turns manual marking off. Its checks are then generated as usual.
- Tests: the prompt test collects every prompt module with `import.meta.glob`, so a new module is checked automatically. A repair-level test checks that a corrected-answer option keeps the answer's image.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `data-backup`: store copies are verified against the live image; the store prune is per-file and treats unreadable backup files as unreadable; the missing-image count covers referenced images only; the restore notice also shows on the opening screen.
- `marking-checks`: the image/maths note in notes-to-cards and multiple-choice option prompts has no copy instruction; an image-only self-marked card whose answer regains text goes back to generated checks.

## Impact

- `src/main/services/backup.ts`, `src/main/services/media.ts` (the reference scan is shared with backups).
- `src/renderer/src/App.tsx` (app-level restore notice), plus one CSS rule.
- `src/main/prompts/modelText.ts`, `notesCards.ts`, `mcqOptions.ts` (new note variant, version bumps).
- `src/main/services/cards.ts` (`editText` clears the automatic manual marking).
- Tests: `backup.test.ts`, `media.test.ts`, `prompts.test.ts`, `modelText.test.ts`, `repair.test.ts`, e2e keyboard walkthrough.
- No new IPC channel, migration, dependency or model call.

## Assumptions

- "Where the app opens" means the Library, the first screen after setup. The notice shows at the top of the Library until it is dismissed, there or in Settings › Backups. It is read from the existing `backup:list` call when the Library is shown.
- The Library notice's Dismiss moves focus to the Library's main heading, because the button is removed. This only happens when the user presses Dismiss, never after an async completion.
- "Referenced" uses the same reference scan as the media sweep: card questions, answers and options, and exam questions, answer keys and options in the restored file. If the restored file's references can't be read (for example, an old schema without those tables or columns), every listed image that wasn't found is counted, as before.
- "Regains text" means the new answer has text, code or maths outside its images (`hasTextBesideImages`). Manual marking is cleared only while the card still carries the automatic reason, so a learner's own choice of manual marking is never undone.
- The store re-hash runs only when the live image is intact. If the live image is missing or damaged, the store copy is left alone, because there is nothing better to replace it with.
