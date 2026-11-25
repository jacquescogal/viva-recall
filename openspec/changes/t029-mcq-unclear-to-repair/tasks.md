# Tasks

## 1. Stable unclear-question code

- [ ] 1.1 Add `MCQ_UNCLEAR_CODE`, `mcqUnclearMessage` and `mcqUnclearReason` to `@shared/mcq`, `code` to `IpcError`/`ApiError`, set the code on `McqUnclearQuestionError`, and add `toIpcError` in `src/main/ipc.ts`. Verify with unit tests: the decline serialises with the code, the reason round-trips, and other errors carry no code.

## 2. Question rework chat (main)

- [ ] 2.1 Add the question rework prompt (`questionReworkContext`, kickoff) in `src/main/prompts/repair.ts`, plus `parseRewriteOptions` and `reworkQuestionTurn` in `src/main/services/repair.ts`. Verify with tests: the context holds the question, options and reason; the first turn needs no user message; non-rewrite options are dropped and retried; nothing is stored.
- [ ] 2.2 Add the `repair:reworkQuestion` channel (zod schema, handler on the appeal agent). Verify with a handler test that no card or repair session is created.

## 3. Editor and screens

- [ ] 3.1 Add `applyGeneratedIfCurrent` in `mcqDraft.ts`. Verify with tests: results for a replaced draft or a changed question are dropped.
- [ ] 3.2 McqOptionsEditor: apply results through the guard, report busy, clear the error on question change, and show "Fix with assistant" on an unclear error. Author and CardDetail: lock the question, switch and Submit/Save while generating, and host the `QuestionReworkChat` pane, putting the accepted question in the draft. Verify with `npm run typecheck`.
- [ ] 3.3 Make Settings "Default multiple-choice options" a 2/3/4 select. Verify with `npm run typecheck`.

## 4. Verification

- [ ] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate --all --strict`, all passing.
