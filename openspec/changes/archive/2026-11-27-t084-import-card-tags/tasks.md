# Tasks

## 1. Planning tags

- [x] 1.1 Add `ImportMapping.tags`, `ImportCard.tags`, `ImportPlan.tags` to src/shared/types.ts and `tags` to the IPC mapping schema; verify with `npm run typecheck`
- [x] 1.2 Add `rowTags` to plan.ts and use it in `buildPlan`: guess the tags column from header lines and a `tags` header, unmark a mapped tags column as metadata, count distinct and dropped tags, show tags in the sample; verify with new plan.test.ts cases (header guess, header-line guess, dropped and over-limit tags, blank cell)

## 2. Writing and exporting

- [x] 2.1 Save each card's tags inside the import transaction in `CardService.import`; verify with cardImport.test.ts cases for both modes and a mid-import failure leaving no tags
- [x] 2.2 Write an optional `tags` column in `toCsv` and pass card tags from `exportCsv`; verify with csv.test.ts (header only when tagged, space-separated cell) and a cardImport.test.ts export/re-import round trip into an empty database

## 3. Import panel

- [x] 3.1 Add the Tags column choice, tag counts and sample Tags column to ImportPanel.tsx; verify with an ImportPanel component test that changes the Tags choice by keyboard, sees the preview re-requested and the Tab order unchanged
- [x] 3.2 Add an e2e screenshot of the import preview with tags (light and dark), check it, and run `npm run e2e`

## 4. Checks

- [x] 4.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --specs --strict` and `openspec validate t084-import-card-tags --strict`, all passing
