## 1. Shared component and styles

- [x] 1.1 Add `components/Segmented.tsx` (native radios, shared name, arrow stopPropagation) with a component test (one tab stop, arrows, disabled)
- [x] 1.2 Replace the theme-control and round-radio rules in `styles.css` with segmented-bar rules (accent fill, focus ring, disabled, wrap/stacked, forced colours); keep checkbox focus rules

## 2. Use it everywhere

- [x] 2.1 ThemeControl, Author (source, card type) and NotesDrafts (draft type)
- [x] 2.2 Setup marker, CardDetail keep/reset schedule, DeckPane delete choices (stacked, picker below while Move is selected)
- [x] 2.3 Update/extend component tests (Segmented, ThemeControl arrows, Setup marker group, DeckPane delete dialog; CardDetail edit tab is covered by the shared component test)

## 3. e2e and docs

- [x] 3.1 Update e2e radio focus, theme hit-area and forced-colours checks; add the delete-dialog unclipped-labels check and `library-deck-delete` shot; README e2e paragraph
- [x] 3.2 Run tests, typecheck, lint and e2e; review the screenshots
