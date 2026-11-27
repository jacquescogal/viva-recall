# Tasks

## 1. Parser and note kind

- [x] 1.1 `src/shared/cloze.ts`: `parseCloze`, `clozeCard`, `clozeCards`, `clozePassage`; verify with `src/shared/cloze.test.ts`
- [x] 1.2 Cloze branch in `src/shared/cardNotes.ts` (fields `{text, extra}`, derivation, card edits refused); verify with `src/shared/cloze.test.ts`

## 2. Services and IPC

- [x] 2.1 CardService `createCloze`, `previewCloze`, `editCloze`; `editNote` shares the diffing edit path and reads the note inside its transaction; verify with `src/main/services/cloze.test.ts` and `src/main/services/notes.test.ts`
- [x] 2.2 Cloze-aware `generatorUserMessage`, `GENERATOR_PROMPT_VERSION` bump, queue passes the note kind; verify with `src/main/services/generation.test.ts` and `src/main/prompts/prompts.test.ts`
- [x] 2.3 IPC channels `cards:createCloze`, `cards:previewCloze`, `cards:editCloze` and result types; verify with `npm run typecheck`

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t089-cloze-cards --strict` pass
