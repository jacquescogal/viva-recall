# Tasks

## 1. Data model

- [x] 1.1 Migration 19 `card_notes` (notes table, `note_id`/`note_ord`, unique index); verify with `src/main/db/notes.test.ts`
- [x] 1.2 Note types and `src/shared/cardNotes.ts` (field validation, reverse derivation); `Card.note`; fixtures gain `note: null`; verify with `npm run typecheck`
- [x] 1.3 Repo: note rows, card mapping, `setCardNote`, `noteSiblingIds`, last-card note cleanup in `deleteCard`, duplicate stays standalone; verify with `src/main/db/notes.test.ts`

## 2. Services and IPC

- [x] 2.1 CardService `createReverse`, `addReverse`, `editNote`, `editText` redirect; verify with `src/main/services/notes.test.ts`
- [x] 2.2 Exams sample at most one card per note; verify with the new case in `src/main/services/exam.test.ts`
- [x] 2.3 IPC channels `cards:createReverse`, `cards:addReverse`, `cards:getNote`, `cards:editNote`; verify with `npm run typecheck`

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t086-reverse-cards --strict` pass
