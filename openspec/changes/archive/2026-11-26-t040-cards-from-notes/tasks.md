## 1. Main process

- [x] 1.1 Add notes limits (`src/shared/notes.ts`), draft types in `src/shared/types.ts`, and generalise tag escaping in `src/main/prompts/repair.ts`
- [x] 1.2 Add the notes prompt (`src/main/prompts/notesCards.ts`) with tagged, escaped notes
- [x] 1.3 Add `generateCardsFromNotes` (`src/main/services/notesCards.ts`): request checks, zod-validated reply, rule checks, one repair retry, 20-draft cap
- [x] 1.4 Add the `notes:generateCards` channel in `src/shared/ipc.ts` and `src/main/ipc.ts`, using the configured option count

## 2. Renderer

- [x] 2.1 Add the `NotesDrafts` component: notes box, type choice, Generate with progress and Cancel, error with Retry, editable draft list with Keep / Discard / Keep all / Discard all
- [x] 2.2 Add the Write / From notes switch to `Author.tsx`

## 3. Tests

- [x] 3.1 Unit tests for prompt building/escaping and output parsing (valid, repaired, invalid twice, counts, kinds, cap, limits)
- [x] 3.2 Component tests for the draft list; live test gated like `mcqOptions.live`
- [x] 3.3 Run npm test, typecheck and lint
