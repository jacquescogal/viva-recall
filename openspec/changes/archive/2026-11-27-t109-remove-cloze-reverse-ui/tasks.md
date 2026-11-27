# Tasks

## 1. Write cards

- [x] 1.1 Remove the Cloze type, Passage/Extra, the gap shortcut and the reverse checkbox from `screens/Author.tsx`; update `Author.test.tsx` (card types offered, no checkbox, one card per Submit) and verify it passes
- [x] 1.2 Delete `clozeDraft.ts`, `useGapShortcut.ts`, `components/ClozeText.tsx`, `ClozePreview` and their tests; drop the gap keys from `shortcuts.ts` and `shortcuts.test.ts`; verify typecheck

## 2. Card page, Study, Repair, Appeal, import

- [x] 2.1 Card page: remove the passage, Related cards, Add reverse card, the note editors (`ClozeEditCard`, reverse mode of `EditCard`), reverse repair copy and the `cards:getNote` fetch; note cards get the "no longer supported" Edit card note and tags save on the card only; update `CardDetail.test.tsx`, `cardEdit/helpers.test.ts` (deleted: it only covered the cloze save message and the note tag comparison) and verify they pass
- [x] 2.2 Study: remove the cloze passage reveal; update `Study.test.tsx` (a cloze card's result is drawn plain, no note fetch) and verify it passes
- [x] 2.3 Repair new-passage line and hint, Appeal reverse-card note, ImportPanel cloze counts and sample marker; update their tests and verify they pass
- [x] 2.4 Remove now-unused cloze, reverse and related-card styles from `styles.css`; grep the renderer for cloze, gap, reverse and sibling and verify only unrelated or package-skip uses remain

## 3. e2e and checks

- [x] 3.1 `e2e/run.mjs`: drop the cloze/reverse EXPECTED_SHOTS, checks and walkthrough steps; move the image step to the Answer and the card-page image check to a free-text card (`study-answer-image`); verify `npm run e2e` is green
- [x] 3.2 Run `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --specs --strict` and `openspec validate t109-remove-cloze-reverse-ui --strict`, and verify all pass
