# Tasks

## 1. Shared pieces

- [x] 1.1 `NoteDetail.cards[].tags` from `repo.getNote`; `readTagText` in `@shared/tags`; verify with `src/main/services/cloze.test.ts` and `src/shared/tags.test.ts`
- [x] 1.2 `insertGap` range fields, generic `clozeDraft.ts` header, `useGapShortcut` hook with native undo; Author uses it, `readTagText` and the shared gap key label; verify with `clozeDraft.test.ts`, `useGapShortcut.test.tsx`, `Author.test.tsx`
- [x] 1.3 `ClozeText` component and its styles section

## 2. Card page and Study

- [x] 2.1 Card page: cloze passage display, related list with this card, sibling tags from the note, `ClozeEditCard` with preview line, writing keys, gap keys and the removal Dialog; Card page shortcuts block; verify with `CardDetail.test.tsx` and `shortcuts.test.ts`
- [x] 2.2 Study result shows a cloze card's passage and extra; verify with `Study.test.tsx`

## 3. End to end

- [x] 3.1 `card-cloze`, `card-cloze-remove` and `study-cloze` screenshots in light and dark; the keyboard walkthrough adds a gap on a cloze card page
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t092-cloze-card-page-study --strict` pass
