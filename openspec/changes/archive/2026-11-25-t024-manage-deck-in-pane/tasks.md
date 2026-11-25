# Tasks

## 1. Pure logic

- [x] 1.1 Add `src/renderer/src/deckPane.ts` (`deckFacts`, `afterCreate`, `afterMove`, `afterDelete`, `importDefaults`) with `deckPane.test.ts` covering New deck at the root, new subdeck, move under C, delete with Move selecting the parent, archived subdeck counts, and the import preview defaulting to the current deck; verify `npm test`

## 2. UI

- [x] 2.1 Add `components/DeckPane.tsx` (header with path, badge, counts, state control, Rename, New subdeck, Move to…, Delete dialog; New deck for All decks); verify `npm run typecheck`
- [x] 2.2 Wire it into `Library.tsx`: remove `ManageDecks`/`DeckRow` and the Manage decks button, share the one-at-a-time panel slot with Import, apply selection/expansion after each action; verify typecheck
- [x] 2.3 `ImportPanel` preselects the current deck (`defaults` from `importDefaults`); update `deckStates.ts` wording; header styles with tokens only, drop unused Manage decks tree styles; verify typecheck

## 3. Verification

- [x] 3.1 Run `openspec validate t024-manage-deck-in-pane --strict`, `openspec validate --specs --strict`, `npm test` and `npm run typecheck`
