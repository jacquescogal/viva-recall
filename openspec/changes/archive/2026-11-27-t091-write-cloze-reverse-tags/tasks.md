# Tasks

## 1. Services and IPC

- [x] 1.1 Optional `tags` on `CardService.create`, `createMcq`, `createReverse` and their IPC channels, saved in the card's transaction; verify with `src/main/services/createTags.test.ts`

## 2. Write cards

- [x] 2.1 `src/renderer/src/clozeDraft.ts`: `clozeKey`, `highestGap`, `insertGap`; verify with `src/renderer/src/clozeDraft.test.ts`
- [x] 2.2 Author: Cloze mode (Passage, Extra, gap keys, live hint), the reverse checkbox, the sticky Tags field and their Enter keys; verify with `src/renderer/src/screens/Author.test.tsx`
- [x] 2.3 Write cards shortcuts block (appended) lists the cloze keys; verify with `src/renderer/src/shortcuts.test.ts`

## 3. End to end

- [x] 3.1 Keyboard walkthrough writes a both-ways card and a cloze card; `write-reverse` and `write-cloze` screenshots in light and dark
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t091-write-cloze-reverse-tags --strict` pass
