# Tasks

## 1. Plan

- [x] 1.1 `buildPlan` plans cloze rows (passage, extra, tags, invalid, duplicates, counts) and `ImportPlan`/`ImportCard` types; `repo.listClozePassages`; verify with `src/main/import/plan.test.ts` and `src/main/import/clean.test.ts`

## 2. Import

- [x] 2.1 `CardService.import` creates cloze notes in both modes via the shared cloze creation helper, keeps each card's id for its tags and batches tag writes through `repo.insertTagsOn`; verify with `src/main/services/cardImport.test.ts`

## 3. Panel

- [x] 3.1 ImportPanel preview line, invalid-rows note, cloze sample rows; verify with `src/renderer/src/screens/ImportPanel.test.tsx` and the e2e import check

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t090-import-cloze-notes --strict` pass
