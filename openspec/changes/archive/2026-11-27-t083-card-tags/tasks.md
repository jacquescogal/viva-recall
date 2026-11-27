# Tasks

## 1. Shared tag rules

- [x] 1.1 Add `src/shared/tags.ts` (limits, `tagKey`, `normaliseTags`, `parseTags`, `tagProblem`, `sortTags`, `TagError`) with unit tests in `src/shared/tags.test.ts`; verify `npm test` passes them

## 2. Storage

- [x] 2.1 Add migration 18 `card_tags` and the `Card.tags` / `TagCount` types; fill `Card.tags` in every card query via `tagsOf`; verify with `src/main/db/tags.test.ts` (sorted tags on get/list, empty list)
- [x] 2.2 Add Repo tag methods; delete tags in `deleteCard` and copy them in `duplicateCard`; verify duplicate/delete tests in `src/main/db/tags.test.ts`

## 3. Service and IPC

- [x] 3.1 Add `TagService` (`setTags`, `addTags`, `removeTags`, `listTags`) wired in `AppContext`, with `src/main/services/tags.test.ts` covering every acceptance scenario (dedupe, missing id rollback, limits, case-insensitive listing, onChange)
- [x] 3.2 Add IPC channels `cards:setTags`, `cards:addTags`, `cards:removeTags`, `tags:list` (zod + handlers; preload and the renderer fake API are typed from `CHANNELS` and need no edit); add `tags: []` to renderer fixtures; verify an IPC test refuses a 41-character tag with a readable error

## 4. Integration

- [x] 4.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t083-card-tags --strict` and `openspec validate --specs --strict`, all passing
