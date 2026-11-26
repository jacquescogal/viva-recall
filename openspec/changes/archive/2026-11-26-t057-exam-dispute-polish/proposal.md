# Proposal

## Why

Exam appeals (t054) have a few loose ends. An appeal that saves a new check set but keeps the verdict leaves the answer on the old set, though t054 says the disputed answer moves to the new version. The appeal agent reads the card's current question, not the one asked in the exam. The card's Appeals tab doesn't say which appeals came from an exam. Listing exams also looks up the card and check set once per answer to decide whether each answer can be disputed.

## What Changes

- An exam appeal that saves a new check-set version moves the disputed answer to that version **even when the verdict is kept**. The answer's check results become the disputed answer's results from the confirm-time regression run against the new version, or none when that run doesn't have them. The verdict, reason, `adjusted_from` and the exam score change only when the verdict changes.
- The appeal agent's context for an exam dispute shows the question as asked in the exam. It also shows the card's current question when that has since been edited. For both study and exam disputes, the check set is labelled "Check set used for marking (version N)" instead of "Active check set". `APPEAL_PROMPT_VERSION` is bumped.
- The card's Appeals tab gets a Source column that reads Exam or Study.
- Listing exams decides which answers can be disputed using one card lookup and one check-set lookup per call, not one of each per answer. The results don't change.
- The `appeals:context` IPC comment is moved to the right channel (no behaviour change).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: Adjusted exam marks (the check set moves on kept verdicts, and results follow it). New requirement: disputability in the exam list is computed in bulk.
- `grade-appeals`: Appeal agent context (the check set used for marking), Exam appeals run like study appeals (the exam-time question), Appeal record (Exam/Study source in the card's history).

## Impact

- Main: `src/main/db/repo.ts` (`overrideExamVerdict`, plus a bulk id-existence read next to the exam reads), `src/main/services/appeals.ts` (`disputed()`, `confirm()`), `src/main/prompts/appeal.ts` (`appealContext`, version bump), `src/main/services/exam.ts` (`list()`/`detail()`).
- Shared: `src/shared/ipc.ts` (comment only).
- Renderer: `src/renderer/src/screens/CardDetail.tsx` (Appeals table).
- Tests: `examAppeals.test.ts`, `appeals.test.ts`, `prompts.test.ts`, `exam.test.ts`, `CardDetail.test.tsx`.
- No migration: `exam_answers.question` is already stored when an exam is created.

## Assumptions

- When the verdict is kept but the check set moves, the answer keeps its reason. The task says the reason changes only with the verdict.
- The disputed answer's confirm-time results come from the regression run that `saveChecks` does at confirm, where the disputed answer is the extra bank entry. That run is against the card's question at confirm time, which is the new question for `ambiguous_question`. Those results are stored even when the run's own verdict differs from the final verdict (save anyway), because they are the new set's results for that answer.
- An appeal that moves only the check set does not mark the exam adjusted. "Adjusted" still means a changed verdict.
- The exam dispute context keeps the card's current answer key, which stays the authority. Only the question shown is the exam-time one.
- The Source column reads "Exam" for an appeal with an exam answer (`exam_id` set) and "Study" otherwise.
