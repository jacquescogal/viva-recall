# Tasks

## 1. From notes

- [x] 1.1 Focus after Keep, Discard, Keep all, Discard all and Undo in `NotesDrafts.tsx`; verify with `NotesDrafts.test.tsx`.

## 2. Option rows

- [x] 2.1 Remove focuses the neighbouring row; Generate returns focus to the filled rows (or Fix with assistant / Generate); verify with `Author.test.tsx`.

## 3. Write cards screen

- [x] 3.1 Pass the captured "Fix with assistant" opener to `QuestionReworkChat`; Esc closes only the chat; verify with `Author.test.tsx`.
- [x] 3.2 Tab-order tests for Write (free text and multiple choice) and From notes in `Author.test.tsx`.
- [x] 3.3 WRITE_CARDS block of `shortcuts.ts`: Esc closes the assistant.

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` and `openspec validate t064-keyboard-write-cards --strict` pass.
