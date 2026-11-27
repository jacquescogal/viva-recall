# Tasks

## 1. Card page

- [x] 1.1 Tabs as an ARIA tab list with roving tabIndex, ← / → / Home / End selecting; verify with `CardDetail.test.tsx`.
- [x] 1.2 Move, Duplicate and Delete stay enabled (`aria-expanded`), panels use `useInlinePanel` plus the trigger fallback and deck-list key handling; verify with `CardDetail.test.tsx`.
- [x] 1.3 Back from an appeal (Appeals tab and History Dispute) focuses the row's button; verify with `CardDetail.test.tsx`.
- [x] 1.4 Edit card and Options forms use the Write cards Enter keys; verify with `CardDetail.test.tsx`.
- [x] 1.5 Card page rows in the CARD_PAGE block of `shortcuts.ts`.

## 2. Repair chats

- [x] 2.1 `useChatFocus` in `Repair.tsx` for RepairChat and QuestionReworkChat (reply box focus, Esc, focus return, Apply focus); card page "Fix with assistant" stays enabled; verify with `Repair.test.tsx` and `CardDetail.test.tsx`.

## 3. Verification

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` and `openspec validate t061-keyboard-card-detail --strict` pass.
