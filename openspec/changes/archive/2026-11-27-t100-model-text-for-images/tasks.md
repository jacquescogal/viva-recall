# Tasks

## 1. Model text

- [x] 1.1 `src/main/prompts/modelText.ts` with `MODEL_TEXT_NOTE` and `restoreImages`; unit tests in `prompts.test.ts`
- [x] 1.2 `markWith` and calibration samples send the model-text view; `services/modelText.test.ts` asserts the diagram scenario
- [x] 1.3 Every prompt builder converts card text, appends the note and bumps its version; prompt tests check the note, versions and conversion (appeal, repair, rework, mcq, notes, generator incl. cloze)

## 2. Generation and rewrites

- [x] 2.1 Image-only answers skip the generator and become ready, self-marked with `IMAGE_ANSWER_REASON`; tests in `services/modelText.test.ts` for image-only, image-plus-text and maths answers
- [x] 2.2 Repair options, question rework options and appeal proposals put image references back; tests in `services/modelText.test.ts`
- [x] 2.3 Card page shows the reason on a ready self-marked card; `CardDetail.test.tsx` case
- [x] 2.4 After the base merge: cloze note passage and extra, settled, markability and gate answers sent as model text; `new_passage` restored from the passage; each field restored only from its own text, from parsed image nodes; `selfMarked` clears the old active check set; tests in `services/modelText.test.ts` and `prompts.test.ts`

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t100-model-text-for-images --strict` and `openspec validate --specs --strict` pass
