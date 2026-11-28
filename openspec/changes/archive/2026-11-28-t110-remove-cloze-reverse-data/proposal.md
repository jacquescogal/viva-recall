# Proposal

## Why

R-040 (final): the app supports no cloze and no reverse cards. The previous step took them out of every screen, but
the database still holds cloze notes, reverse notes and their cards, and the main process still creates, edits,
imports, queues and buries them. This step deletes that data once, safely, and removes the code that served it, so
every card in the app is a standalone free-text or multiple-choice card.

## What Changes

- **Migration 23 deletes every card of a note** (all cloze cards and both cards of every reverse note) with every row
  that names them: check sets, bank entries, marks, review log, schedules, generation jobs, repair sessions, appeals
  (study and exam), tags. It then drops the `notes` table and the `note_id`, `note_ord` and `buried_by_log` card
  columns (table rebuild). Exam results stay readable: their question snapshots are kept. A lone reverse card whose
  other card was deleted earlier goes too.
- **Safety backup for destructive migrations**: a migration can be marked destructive (23 is). On an existing
  database it runs only after the pre-migration backup was written and checked (file exists, integrity check ok,
  same card count). If not, nothing is migrated, the app does not open and a message box says "Couldn't make a
  safety backup before removing cloze and reverse cards, so nothing was changed" with Retry and Quit.
  Non-destructive migrations keep "a backup failure never blocks".
- **Main services lose notes**: no reverse or cloze creation, no note editing or preview, no "one card per note" in
  study queues or exams, no sibling burying on a rating and no unburying on undo, no note-based question clarifying
  for appeals, no cloze passage fixes in repair, no note fields in the image sweep.
- **IPC and preload**: the channels `cards:createReverse`, `cards:addReverse`, `cards:getNote`, `cards:editNote`,
  `cards:createCloze`, `cards:previewCloze` and `cards:editCloze` are removed with their types. Rating results no
  longer list buried siblings. **BREAKING** for any caller of those channels (none remain in the renderer).
- **Shared code**: the cloze parser module, the note field rules module, the cloze parts of the formatting module and
  the card's `note` field are removed. The card page's "card type no longer supported" branch goes with it.
- **Text import** skips and counts cloze rows (notetype, or `{{cN::` in the question or answer). A row of a
  reversed-card note type ("… (and reversed card)", "… (optional reversed card)") is imported front to back and only
  its reverse card is counted as skipped, as the deck package import does. Export never writes a cloze or reverse row
  (none can exist).
- **Specs**: the cloze-cards and card-notes capabilities are retired (every requirement REMOVED with a reason);
  card-import-export, review-scheduling, data-backup, daily-limits, exam-mode, card-tags, card-media,
  card-formatting, card-authoring and card-repair drop or restate their note and cloze parts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cloze-cards`: retired; every requirement removed.
- `card-notes`: retired; every requirement removed (notes, reverse cards, one card per note, sibling burying and its
  undo, timezone for burying, note tags, appeal fixes on note cards, card page for note cards).
- `card-import-export`: cloze rows are skipped and counted; reversed-card rows import front to back with their
  reverse card counted as skipped; the cloze import requirements are removed; the short-answer and preview
  requirements no longer name cloze cards or another app.
- `review-scheduling`: a rating and its undo change only the rated card; ratings carry no timezone for burying.
- `data-backup`: a destructive upgrade needs a pre-migration backup that succeeded and was checked, or the app
  refuses to open with Retry and Quit; the upgrade's deletion (lone reverse cards included) is stated.
- `daily-limits`: queues and held-back counts no longer defer note siblings.
- `exam-mode`: no "one card per note" rule; exams whose cards were deleted stay readable.
- `card-tags`: the card page Tags scenario about a card in a note is removed.
- `card-media`: the image sweep no longer reads note fields.
- `card-formatting`: the cloze gap pass-through requirement is removed.
- `card-authoring`: the "Cloze preview" scenario is reworded (its name is kept, see design).
- `card-repair`: the cloze passage fix requirement is removed (no cloze card can be repaired).

## Impact

- `src/main/db/migrations.ts` (migration 23, `destructive` flag), `src/main/db/connection.ts` (checked safety
  backup, `SafetyBackupError`), `src/main/startup.ts` and `src/main/index.ts` (Retry/Quit), `src/main/db/repo.ts`, `src/main/services/{cards,study,exam,repair,
  appeals,generation,media}.ts`, `src/main/import/plan.ts`, `src/main/ipc.ts`, `src/shared/{ipc,types,richText}.ts`;
  `src/shared/cloze.ts` and `src/shared/cardNotes.ts` deleted.
- Renderer: `CardDetail.tsx` (unsupported branch), `ImportPanel.tsx` (skip counts), `ImageInsert.tsx` (unexport
  `PreviewField`), and tests/fixtures that built note cards or named the removed channels.
- `e2e/run.mjs`: the MATHS_PLAIN comment is restored.
- Left for T-111: the model prompts' cloze and note wording (generator cloze message and `noteKind` option, repair
  context `note` and cloze rules, repair `new_passage` in the option schema and type), and the `NoteKind`/`NoteFields`
  types they still use.

## Assumptions

- (Human decision) A row of a reversed-card note type is imported front to back and only its reverse card is
  skipped and counted. The note type is recognised by "(and reversed card)" or "(optional reversed card)" in its
  name, case-insensitive; other names containing "revers" are ordinary. Without a notetype column no reverse card is
  counted. An "optional reversed card" row counts one skipped reverse card even when its Add Reverse field is empty
  (the text export does not reliably name that field).
- A row that is cloze by its notetype or markup is counted once, as cloze, even if its notetype also names a
  reversed card. Cloze rows are counted before validity and duplicate checks, so a malformed cloze row is counted as
  cloze, not invalid; a reversed-card row skipped as invalid or duplicate counts no reverse card.
- (Human decision) A reverse card whose other card was deleted earlier is deleted by migration 23 too.
- The safety-backup prompt is a native message box shown before any window opens (there is no start-up error screen
  to reuse, and the renderer needs the opened database). It is keyboard-usable: Tab/arrows move between Retry and
  Quit, Enter chooses Retry (default), Escape chooses Quit.
- When a destructive migration is pending and its backup fails, no pending migration runs, including earlier
  non-destructive ones, so the message "nothing was changed" holds and no migration after a skipped one runs.
- The tz argument of study submit/manualRate/selfRate is still accepted by the IPC schema so the unchanged Study
  screen keeps working, but main ignores it; the spec no longer requires it.
- Images referenced only by deleted note fields or cards become unreferenced and go in the next start-up sweep
  (they are old, so past the 24-hour grace); the pre-migration backup keeps them through the backup image store.
- Specs outside the task's listed capabilities (daily-limits, exam-mode, card-tags, card-media, card-formatting,
  card-authoring, card-repair) are updated because their note or cloze text would otherwise describe removed
  behaviour; the card-authoring rename and card-repair removal were asked for by the T-109 hand-off.
