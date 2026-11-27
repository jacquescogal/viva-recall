# Tasks

## 1. Main process

- [x] 1.1 `CardService.clarifyQuestion` and the appeal confirm/send changes (reverse note kept in step, cloze refused); verify with new cases in `src/main/services/appeals.test.ts`

- [x] 1.2 `addReverse` copies the card's tags; `confirm` validates a note card's clarified fields before saving checks; verify with `src/main/services/notes.test.ts` and `src/main/services/appeals.test.ts` (confirm-side cloze refusal, blocked gate, up-front refusal)

## 2. Card page

- [x] 2.1 Note fetch, `RelatedCards` and `relatedLabel`; verify with CardDetail tests (link opens sibling with the same Back; cloze "gap n")
- [x] 2.2 `CardTags` field (Enter/blur save to the card and siblings, inline problem); verify with CardDetail tests
- [x] 2.3 Add reverse card action (status, focus on the new link, absent for mcq/note cards); verify with CardDetail tests
- [x] 2.4 Reverse edit form (front/back, both-cards copy and schedule labels, Write cards keys, confirmation) and repair copy; verify with CardDetail tests
- [x] 2.5 Appeal proposal note for reverse cards' ambiguous-question fix; verify with `src/renderer/src/screens/Appeal.test.tsx`

## 3. End to end

- [x] 3.1 e2e: light/dark card page shots of a reverse card with its related card and tags, and a keyboard Add reverse card step; verify with `npm run e2e` and reading the shots
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --specs --strict` and `openspec validate t088-card-page-notes-tags --strict` pass
