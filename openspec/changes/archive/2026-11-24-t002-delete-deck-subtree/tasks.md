## 1. Repository

- [x] 1.1 Extend `Repo.deleteDeck`: Move lifts direct subdecks to the parent with "(n)" renames and rejects targets in the subtree; Delete removes the whole subtree and its cards; all in one transaction
- [x] 1.2 Make the `move` target optional in `DeckDeleteMode` and the `decks:delete` IPC schema (required only when the deck has its own cards)
- [x] 1.3 Tests in `decks.test.ts` for every scenario (move + lift, subtree delete, clash rename, target in subtree, no own cards, rollback)

## 2. Manage decks UI

- [x] 2.1 Add a pure dialog-text helper in `src/shared/deckTree.ts` with tests
- [x] 2.2 Replace the "move or delete its subdecks first" notice with the delete dialog for decks with subdecks, stating the subdeck count and using own-card counts

## 3. Seed test and checks

- [x] 3.1 Switch `seed.test.ts`'s deletion test to one `deleteDeck` call on the "Solar System" root
- [x] 3.2 Run `openspec validate --strict`, `npm test` and `npm run typecheck`
