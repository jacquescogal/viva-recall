# Design

## Context

See proposal.md for the motivation. Today `Repo.overrideExamVerdict` updates the row only when `verdict <> @verdict`. That makes `check_set_id = coalesce(@cs, check_set_id)` a no-op on kept verdicts. `AppealService.confirm` gets the confirm-time regression run back from `CardService.saveChecks` (`res.regression`), and the disputed answer is in that run as the extra bank entry with id `new0`. `ExamService.list()` calls `detail()` per exam, which calls `undisputable()` with `repo.getCard` and `repo.getCheckSet` predicates for each answer.

## Goals / Non-Goals

**Goals:** the check set moves on kept verdicts, the stored results match the stored check set, the exam-time question is in the agent's context, the Exam/Study label, and bulk disputability lookups.

**Non-Goals:** re-marking the disputed answer with a separate marker call, changing which question the gate run uses, or showing the exam-time answer key to the agent.

## Decisions

- **`overrideExamVerdict(examId, position, verdict, reason, checkSetId, results)`**: one transaction. It reads the row (finished exam, answered, marked) and returns false if there is none. It then works out `verdictChanged` and `moves = checkSetId !== null && checkSetId !== row.check_set_id`. If `moves`, it sets `check_set_id = @cs` and `results_json = @results` (JSON, or NULL when there are no results). If `verdictChanged`, it updates `verdict`, `reason` and `adjusted_from` as before and rescores. It returns `verdictChanged || moves`. Two plain UPDATEs are easier to read than one UPDATE full of CASE expressions.
- **What `results_json` becomes when the set moves**: the `results` of the `new0` entry of `saveChecks`'s regression run, which is the disputed answer marked by the new version at confirm. When the entry is missing, `results_json` becomes NULL, so results from the old set never sit next to the new `check_set_id`. On a verdict change with no new set (`marker_misjudged`), the results stay. They are still the stored set's results.
- **Exam-time question**: `Disputed` (in `appeals.ts`) gets `exam_question: string | null`, which is `exam_answers.question` for exam disputes and null for study. `appealContext` takes an optional `examQuestion`. When it is set, the card section reads "Question as asked in the exam" with that question, and when `card.question` differs it adds "The card's question has since been edited to" with the current question. Labelling the check set "Check set used for marking (version N)" applies to both sources, because `context()` already passes the set that marked the answer (`old_check_set_id`). `APPEAL_PROMPT_VERSION` → `appeal-2026-11-26.1`.
- **Bulk disputability**: new repo reads `existingCardIds(ids)` and `existingCheckSetIds(ids)` run one `SELECT id … WHERE id IN (SELECT value FROM json_each(?))` each and return a `Set`. `ExamService.list()` loads every exam's rows first, then makes one call to each over all of them, and passes the sets to `detail(s, rows, refs)`. `get()` does the same for a single exam. `undisputable()` keeps its predicate signature, so `openExam` is unchanged. The alternative was a per-call memo around `getCard`, but that is still one query per distinct card.
- **Source column**: `a.exam_id ? 'Exam' : 'Study'` as a badge in a new "Source" column of the Appeals table.

## Risks / Trade-offs

- [Results from a saved-anyway run can disagree with the final verdict] → They are still the honest output of the new set for that answer, and the verdict is the appeal's decision, as with `marker_misjudged`.
- [The gate run uses the card's current question, not the exam-time one] → This is unchanged behaviour and out of scope. It is noted here so it can be followed up separately.
