# Tasks

## 1. Prompt escaping

- [x] 1.1 Widen `escapeTagged` in `src/main/prompts/repair.ts` to neutralise `<` followed by optional whitespace, optional `/`, optional whitespace and a tag name; verify with new cases in `src/main/prompts/prompts.test.ts` (`< /reason>`, `</ reason>`, `<  question>`, exactly one `</reason>`)

## 2. Too-long notice

- [x] 2.1 Add a pure `reworkNotice` helper to `src/renderer/src/reworkPane.ts` (send / sent / reset); verify with tests in `src/renderer/src/reworkPane.test.ts`
- [x] 2.2 Use `reworkNotice` in `QuestionReworkChat` (`src/renderer/src/screens/Repair.tsx`): reset on start, send before sending, sent after success; verify with `npm run typecheck`

## 3. Import order

- [x] 3.1 Move the `../reworkPane` import in `src/renderer/src/screens/CardDetail.tsx` above the `./` imports; verify by reading the import block and running `npm run typecheck`

## 4. Verify

- [x] 4.1 `openspec validate t032-rework-chat-polish --strict`, `npm test` and `npm run typecheck` pass
