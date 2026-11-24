# Tasks

## 1. Backend follow-ups

- [x] 1.1 `repo.moveCards`: check each update's row count instead of a lookup per card; `duplicateCard`: user-facing "no longer exists" error. Verify: `decks.test.ts` passes, with new tests for moving to the cards' own deck and duplicating a deleted card.

## 2. Library selection and bulk move

- [x] 2.1 Add `librarySelection.ts` (toggle, select-all for shown, mixed state, filters key, moved message, picker exclude) with `librarySelection.test.ts`. Verify: unit tests pass.
- [x] 2.2 `CardTable` optional checkbox column with header select-all; Library selection state cleared on filter change; toolbar "N selected" and "Move to…" (disabled with no selection) opening the single deck picker, moving and flashing "Moved N cards to <path>". Verify: typecheck passes; behaviour matches the library scenarios.

## 3. Card page and Author

- [x] 3.1 CardDetail: deck path badge, "Move to…" and "Duplicate" (target defaults to the current deck; opens the copy) beside Delete for both kinds; state resets on id change. Verify: typecheck passes; no new tabs added.
- [x] 3.2 Author: "Choose a deck" hint in multiple-choice mode with no deck chosen. Verify: typecheck passes.

## 4. Verification

- [x] 4.1 Run `openspec validate t011-move-duplicate-ui --strict`, `npm test` and `npm run typecheck`; all pass.
