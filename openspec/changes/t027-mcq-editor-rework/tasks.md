## 1. Shared and main

- [ ] 1.1 Add `MCQ_OPTION_MAX_CHARS` to `src/shared/mcq.ts`, use it in the IPC schemas, and reject over-long generated answers/wrong options in `mcqOptions.ts` (repairable), with a test
- [ ] 1.2 Add `mcqDefaultOptions` (2–4, default 2) to `AppConfig`, `AppConfigSchema` and `DEFAULT_CONFIG`; clamp it in `ConfigStore.get`, with a test

## 2. Draft logic

- [ ] 2.1 Rework `mcqDraft.ts` to answer-on-top (`options[0]` is the answer, 2–4 rows), with `draftFromMcq` moving the correct option to the top, `toInputs`, `draftErrors` ("Write the answer"), `draftChanged`, `generateRequest` and `applyGenerated`
- [ ] 2.2 Rewrite `mcqDraft.test.ts` for the new rules and the acceptance scenarios

## 3. UI

- [ ] 3.1 Rework `McqOptionsEditor`: Answer row label, wrong rows with Remove, "Add option", Generate with busy state and inline error
- [ ] 3.2 Wire `Author.tsx` (starting rows from the setting, passed from `App.tsx`) and `CardDetail.tsx` (question passed for Generate)
- [ ] 3.3 Add the "Default multiple-choice options" field to the Settings screen

## 4. Checks

- [ ] 4.1 `openspec validate --strict`, `npm test`, `npm run typecheck`
