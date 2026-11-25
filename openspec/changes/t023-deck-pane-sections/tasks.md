# Tasks

## 1. Pure logic

- [ ] 1.1 Add `breadcrumb`, `paneSections`, `subdeckRows`, `relativeDeckNames`, `sectionCount`, `sectionEmpty`, `navigateTo`, `clearSearch`, `syncFallback` to `deckPane.ts`, removing `paneTitle`; verify with new cases in `deckPane.test.ts` covering every scenario's logic (`npm test`)
- [ ] 1.2 Make `toggleAllShown` keep selections outside the given ids; verify in `librarySelection.test.ts`

## 2. UI

- [ ] 2.1 DeckHeader: breadcrumb title with clickable ancestors and full-path tooltip, `onNavigate` prop; `SubdeckList` component (verify by typecheck and the breadcrumb tests)
- [ ] 2.2 Library: render Subdecks / In this deck / In subdecks (Decks / Cards for All decks) as siblings of DeckHeader with counts and empty states; CardTable `deckLabels`; Clear search keeps the deck; empty-deck state (verify by typecheck and the section tests)
- [ ] 2.3 ImportPanel re-syncs its fallback deck to the current deck until a file is picked (verify with `syncFallback` tests)
- [ ] 2.4 CSS: breadcrumb, subdeck list, narrow-window rule using colour tokens only (verify by inspection: no literal colours added)

## 3. Verification

- [ ] 3.1 `npm test`, `npm run typecheck` and `openspec validate --all --strict` pass
