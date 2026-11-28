# Design

## Context

Step 2 of 3 of R-040. Step 1 (T-109) removed every renderer use of cloze, reverse and note channels; the card page
still shows a card with `note` set as an unsupported, read-only card. The database still has the `notes` table
(migration 19), `cards.note_id`/`note_ord` (19) and `cards.buried_by_log` (20). Step 3 (T-111) removes the model
prompts' cloze wording, the repair `new_passage` proposal and the prompt-only note types.

Every row that names a card, found by reading the schema for `card_id` and the other card/note references:
`check_sets.card_id`, `bank_entries.card_id`, `marks.card_id`, `fsrs_cards.card_id`, `review_log.card_id` (and
`review_log.mark_id`, `review_log.superseded_by`), `generation_jobs.card_id`, `repair_sessions.card_id` (and its
`check_set_id`), `card_tags.card_id`, `appeals.mark_id` / `appeals.(exam_id, exam_position)` /
`appeals.old_check_set_id` / `appeals.new_check_set_id`, `cards.active_check_set_id`, `cards.note_id`,
`cards.buried_by_log`, and the FK-less snapshot columns `exam_answers.card_id` / `exam_answers.check_set_id`. Images
(`media`, migration 21) are not referenced by key; their references live in card, note and exam text.

## Goals / Non-Goals

**Goals:**
- One migration (23) that deletes every card of a note, every row naming one, the notes and the note columns,
  leaving `PRAGMA foreign_key_check` and an orphan check empty.
- Main, shared, IPC and preload code no longer know about notes, cloze or reverse cards.
- The text import skips and counts cloze rows and imports reversed-card rows front to back, counting their reverse
  cards; export can only write standalone cards.
- The deletion never runs without a written and checked safety backup.

**Non-Goals:**
- Model prompt text and prompt versions (T-111). The generator prompt keeps its `noteKind` option and the repair
  context its `note` input until then; services simply stop passing them.
- The deck package import, which already skips cloze notes and reverse cards with its own counts.

## Decisions

- **What is deleted: every card with `note_id` set.** The `notes.kind` CHECK allows only 'reverse' and 'cloze', so
  this is exactly the cloze cards and both directions of every reverse note, including (a human decision) a reverse
  card whose sibling
  was already deleted. No content heuristics (such as `{{c1::` in a standalone card's text) are used: a standalone
  card is never touched.
- **Explicit deletes, not cascades.** The migration runner turns foreign keys off, so `ON DELETE CASCADE` does not
  fire. The migration deletes, in dependency order, each table's rows for the doomed cards (same order as
  `Repo.deleteCard`): clear `active_check_set_id`, review log, repair sessions, appeals on their marks, appeals on
  their exam answers, any appeal naming one of their check sets, marks, check sets (after clearing `parent_id`), bank
  entries, schedules, generation jobs, tags, then the cards. Any surviving `review_log.superseded_by` that named a
  deleted entry is cleared (none is expected; it keeps the foreign-key check clean).
- **Exam results are kept (snapshot).** `exam_answers` already snapshots question, answer key, options, verdict and
  reason, and deliberately has no foreign key to cards or check sets, so `Repo.deleteCard` already leaves it. The
  migration does the same: exams and their scores stay readable, the result screen already copes with a missing card
  or check set, and an answer that was never marked reports that its checks no longer exist. Appeals on those exam
  answers are deleted, as `deleteCard` does, because they reference the deleted check sets. Alternative: delete the
  exams that asked a deleted card. Rejected: it loses the learner's past results for no gain.
- **Drop the note schema with the rebuild pattern.** `note_id` has a foreign key and `note_ord` a CHECK, so SQLite's
  `DROP COLUMN` refuses them. As `relaxMarkRefs` and `allowImportedSource` do, the new `cards` table is derived from
  its current definition with the three column definitions cut out (the migration throws if any of them survives),
  rows are copied by the remaining column names, the old table is dropped, the new one renamed, and every remaining
  index recreated (`cards_note_ord` and `cards_buried_by_log` are dropped first). Then `notes` is dropped. Other
  tables keep referring to `cards` by name, so their foreign keys still resolve.
- **A checked safety backup before a destructive migration.** `Migration` gets an optional `destructive: { what }`
  flag; migration 23 sets it. `openDatabase` still writes the `VACUUM INTO` pre-migration backup of an existing file
  before running any pending migration. When a pending migration is destructive, the backup must also pass
  `verifyBackup` (file exists, `integrity_check` is ok, same `cards` count as the live database), and a missing
  backups folder counts as a failure. On any failure `openDatabase` closes the database and throws
  `SafetyBackupError` before running **any** migration, so "nothing was changed" is literally true and nothing after
  the skipped migration runs. A backup that was written but failed its check is deleted first (with any SQLite side
  files); if it can't be deleted it is renamed with a `.failed` suffix, which has no backup name, so the Backups
  panel, the restore list and the newest-three retention never see it. New backup names also skip a name whose
  `.failed` copy exists. Non-destructive migrations keep the old behaviour: the failure is reported through
  `onBackupError` and migrating goes on. A brand-new database needs no backup (nothing to lose).
- **Refuse to open, with Retry and Quit, rather than defer.** Deferring the deletion to a later start would leave the
  app running on a schema with notes the code no longer understands, and the next migration (24, from a later task)
  could not run past it. Refusing keeps one schema per app version. `AppContext` lets the error through;
  `src/main/index.ts` opens it via `openWithSafetyRetry` (`src/main/startup.ts`), which shows a native message box
  (`safetyBackupDialog`: the message, the reason, what to check and the backups folder; Retry is the default, Escape
  is Quit). Retry builds the context again, which takes and checks a fresh backup; Quit quits. A native box is used
  because there is no start-up error screen and the renderer can't run without the opened database; it is
  keyboard-usable and read by screen readers. The e2e run starts on a new database, so it never shows the box; the
  loop, the box's contents and `AppContext`'s refusal are unit-tested.
- **Images.** Note fields are no longer scanned by the start-up sweep (the table is gone). Images only the deleted
  cards or notes used become unreferenced and are removed by the next sweep; the pre-migration backup and the backup
  image store keep them. The repo's reference kind for JSON text is renamed from `note_json` to `json` (it now only
  carries multiple-choice options).
- **Services.** `CardService` loses reverse/cloze creation, note get/edit/preview and the note branch of `editText`
  and `clarifyQuestion`; `clarifiedNoteFields` goes. `StudyService` loses `onePerNote`, sibling burying in `rated`, the
  burial hand-over in `upgradeEasy` and the unbury in `undo`; results lose `buriedSiblings`. `Repo` loses the note
  queries, `noteKindOf`, `dueSiblingIds`, `cardsBuriedBy`, `moveBuriedBy` and the `byLog` argument of `setBuried`.
  `ExamService.start` no longer skips a second card of a note. Repair and appeals lose their cloze/note branches
  (`passageError`, the cloze path of `parseOptions` and of applying an option, `clozeAnswerPassage`,
  `refusedOutcome`), all unreachable once no card has a note.
- **Rating timezone.** The IPC schema for `study:submit`, `study:manualRate` and `study:selfRate` still accepts the
  trailing offset, so the Study screen (not part of this step) keeps working; the handlers drop it and the services no
  longer take it.
- **Text import.** `buildPlan` checks for cloze before validating a row (`isCloze`: notetype contains "cloze", or
  the raw question or answer has `{{c<n>::`); such rows are counted in `skipped.cloze` and never planned. A row whose
  notetype matches `makesReverseCard` ("(and reversed card)" / "(optional reversed card)") is planned like any row,
  front to back, and once kept adds one to `skippedCards.reverse`, mirroring the package import's `skippedCards`.
  `clozeNotes`, `clozeCards`, the sample's `clozeCards`, the cloze duplicate key space and `Repo.listClozePassages`
  go. The import panel shows "N cloze rows: cloze cards aren't supported" among the skipped rows and "N reverse cards
  skipped: reverse cards aren't supported" after them, naming no other app.
- **Spec deltas keep requirement names.** Requirements whose note or cloze scenarios no longer hold are MODIFIED
  under their existing names, the scenarios kept and reworded to the current behaviour (OpenSpec refuses a MODIFIED
  block that drops a scenario). Scenario renames (the terse-answers scenario, now "Terse imported answers"; "Gap markup drawn as written";
  the daily-limits "Deferred cards" scenarios) are made in the main specs directly (header only), since no delta can
  rename a scenario.
- **Shared code.** `src/shared/cloze.ts`, `src/shared/cardNotes.ts`, the shared `parseInline` (only cloze fragments
  used it) and the cloze notes in `richText.ts` go. `Card.note`, `CardNote`, `Note`, `NoteDetail`, `NoteCardChanges`,
  `ClozePreview`, `NoteEditResult` and `ClozeEditResult` go. `NoteKind` and `NoteFields` stay, marked as used only by
  the prompts, for T-111 to remove with them.

## Risks / Trade-offs

- [The app can't open until a backup can be written] → Deliberate: the alternative is deleting data with no copy. The
  message names the reason and the backups folder; Quit leaves everything unchanged.
- [A backup written and checked can still be lost later] → It is a pre-migration backup, kept by retention (newest 3).
- [Rebuilding `cards` from its stored SQL depends on the exact column text] → The migration checks the rebuilt SQL has
  none of the dropped columns and throws (rolling back) otherwise; the test runs it on a database built by the real
  migrations 1-22.
- [A restored old backup brings the note cards back] → The restored file is migrated on the next open, which takes a
  new pre-migration backup and deletes them again.
- [Images only a deleted card used are swept at the next start] → They stay in the pre-migration backup's image store.
