# Tasks

## 1. Picking the question

- [x] 1.1 Add pure `pickQuestion` in `src/main/domain/variants.ts` with seeded-rng tests in `variants.test.ts` (first showing, setting off, multiple choice, stale only, fresh vs stale distribution)

## 2. Recording and marking the shown question

- [x] 2.1 Migration 26 `marks.question_shown`; `MarkRow.question_shown`; `insertMark` stores it; repo `newCardIds` and `variantsFor` batch queries; verify with repo/migration tests
- [x] 2.2 `StudyService.due` attaches `variant` via `pickQuestion`; `submit` takes the variant id, marks against its text and records `question_shown`; verify in `study.test.ts` (first showing, seeded repeated study, setting off, marker state)
- [x] 2.3 `ExamService.start` snapshots the picked question; verify in `exam.test.ts` (reworded question marked, setting off always original)

## 3. Appeals

- [x] 3.1 Appeals pass the shown question to `appealContext`; reword the question section and bump the prompt version; verify in `appeals.test.ts` (agent prompt holds the variant text) and `prompts.test.ts`

## 4. IPC and Study screen

- [x] 4.1 Drop the trailing tz on `study:submit`/`manualRate`/`selfRate`, add the variant id to `study:submit`; Study.tsx shows `item.variant` text and sends its id; verify in `ipc.test.ts` and `Study.test.tsx`

## 5. Checks

- [x] 5.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t113-ask-variants --strict`
