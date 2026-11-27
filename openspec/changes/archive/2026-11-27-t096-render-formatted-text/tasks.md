# Tasks

## 1. Parser follow-ups

- [x] 1.1 Code-point flanking in `richText.ts`, `LNode.depth` cap doc, explicit timeout on the long-input test; tests for the emoji and renumbering scenarios (`npm test`)

## 2. Renderer

- [x] 2.1 Add `katex` (bundled, fonts never inlined), import its CSS, list it as bundled and run `npm run licenses`; `npm run build` emits the fonts under `out/renderer/assets`
- [x] 2.2 `components/RichText.tsx` (blocks, inline mode, maths, error, image node drawn by MediaImage) with tests for the display, maths, safety and image scenarios
- [x] 2.3 `ClozeText` formats the passage through placeholders; tests for the cloze scenarios

## 3. Screens

- [x] 3.1 RichText in Study, Exam, ExamResults, Appeal, CardDetail (heading and new answer line); screen tests still pass
- [x] 3.2 toPlainText in Library, DeckNav, StudySummary, ImportPanel, exam lists and marking; test for the Library row scenario

## 4. End to end

- [x] 4.1 Fixture card with maths and bold; e2e checks drawn maths in Study and on the card page with fonts from the app and no renderer request, plain Library row; light and dark screenshots read; keyboard walkthrough green
- [x] 4.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t096-render-formatted-text --strict`, `openspec validate --specs --strict` pass
