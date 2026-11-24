# Tasks

## 1. Option list logic

- [x] 1.1 Add `src/renderer/src/mcqDraft.ts` (draft state ops, input conversion dropping blanks, validation wrapper, Enter rule) and verify with `src/renderer/src/mcqDraft.test.ts` under `npm test`
- [x] 1.2 Add `components/McqOptionsEditor.tsx` (radio, text, remove, add; focus handle) with styles in `styles.css`; verify with `npm run typecheck`

## 2. Write cards

- [x] 2.1 Add the Free text / Multiple choice switch and the MCQ editor to `Author.tsx`, submitting via `cards:createMcq`, clearing while keeping mode and deck, disabled submit with hint; verify with `npm run typecheck` and the Enter-rule tests

## 3. Card detail

- [x] 3.1 In `CardDetail.tsx`, give MCQ cards an Options tab that edits via `cards:editMcq`, and hide checks/run/bank tabs, Regenerate, Manual marking and repair for them; verify with `npm run typecheck`

## 4. Integration

- [x] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate t007-mcq-authoring-ui --strict`, all passing
