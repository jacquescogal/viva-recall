# Design

## Context

T-006 stores multiple-choice cards with `kind = 'mcq'` and `options_json = {options, correct}` and keeps them out of `Repo.dueCards` with a `kind = 'free'` filter. The `marks` table was built for marker output: `check_set_id` and `marker_profile_id` are `NOT NULL` foreign keys. `review_log.mark_id` and `appeals.mark_id` reference `marks(id)`. `deckStats` and `readySchedules` already count every ready card, multiple-choice included. T-003 is editing `study.ts` and `repo.ts` at the same time, so edits there stay small.

## Goals / Non-Goals

**Goals:** study multiple-choice cards end to end; keep one pure marking rule for exam mode (T-012) to reuse; keep due counts, forecast and maturity in line with the queue.

**Non-Goals:** exam mode; new verdict subtypes or summary labels for multiple choice; changing the manual-marking toggle.

## Decisions

1. **Pure rule in `src/main/domain/mcq.ts`.** `markChoice(mcq, chosenText)` returns `{ verdict, rating, chosen, correct, reason }` (`chosen`/`correct` are indexes in the card's stored option order), or throws when the text is not one of the options. It compares by option identity (index found by normalised text: trimmed, lower-cased), never by display position. `rating` is 3 for correct and 1 for wrong. Exam mode can call it without the study service.
2. **Shuffle in the main process.** `StudyService.due` adds `choices: string[]` (option texts in a fresh Fisher–Yates order, from an injectable `random`) to each multiple-choice `StudyItem`. The renderer shows `choices` and sends back the chosen text. Alternative: shuffle in the renderer. Rejected because it can't be tested in the service tests and would require exposing ordering logic in UI code.
3. **Submitting.** `StudyService.submit` branches on `card.kind === 'mcq'` before the manual-marking and marker paths. It marks with `markChoice`, inserts a mark, and applies the rating via `Scheduler.apply(..., 'auto', mark.id, now, thinkMs)`. It returns a new result kind `{ kind: 'choice', mark, verdict, log, chosen, correct }`, where `correct` is the correct option's text. `MarkingService` is not touched, so no marker request and no calibration check happen.
4. **Mark storage (migration 10).** The `marks` table is rebuilt with nullable `check_set_id` and `marker_profile_id`, keeping all columns, rows and indexes (copied from the current definition, so columns added by other migrations survive). The runner already disables foreign keys around migrations, so the rename keeps `review_log`/`appeals` references valid. `MarkRow.check_set_id` and `marker_profile_id` become `string | null`. Multiple-choice marks store NULL for both, `results = {}`, `learner_answer` = chosen text, `subtype` = NULL, and a reason naming the chosen and correct options. Alternatives considered: a separate `mcq_marks` table (breaks `review_log.mark_id` foreign keys and mark history), or a placeholder check set (fake data that would show up in check versions).
5. **No appeals.** `AppealService.open` refuses marks whose card is multiple choice (or whose `check_set_id` is NULL). In the UI, the study result for `choice` never renders Dispute. Card detail hides the Dispute button and shows "—" for the check version on multiple-choice marks.
6. **Due queue.** Drop `c.kind = 'free'` from `dueCards`. Its filter (`status = 'ready' AND due_at <= at`) then matches `deckStats` and `readySchedules` exactly. A repo test pins that agreement.
7. **Keys.** `keys.ts` gains `choiceKey(e, count)`, which returns the 0-based index for an unmodified, non-repeat digit `1..count` (max 8). Study uses a window key listener only while a multiple-choice card is unanswered: digits choose and Enter submits. Once the result shows, the existing action row takes over and rating keys keep their meaning.

## Risks / Trade-offs

- [Table rebuild on upgrade] → Done inside the migration transaction with foreign keys off. A migration test checks that existing marks, linked log entries and appeals survive, and that NULL references are accepted.
- [Card edited mid-session] → Submit by text fails with a readable message, and nothing is recorded.
- [Concurrent T-003 edits in `study.ts`/`repo.ts`] → Changes are confined to `dueCards`' WHERE clause, the mark insert type and new branches in `due`/`submit`.

## Migration Plan

Migration 10 runs automatically on start and is not reversible. Ids 7–9 are reserved for T-014, T-012 and T-005; the runner applies migrations by id from `schema_migrations`, so the gap and any order of landing are fine. The rebuild derives the new table and its indexes from the current `marks` definition, so it relies only on migrations up to 6 and keeps any column or index a later migration adds. Old builds would still read the rebuilt table, because only nullability changed.
