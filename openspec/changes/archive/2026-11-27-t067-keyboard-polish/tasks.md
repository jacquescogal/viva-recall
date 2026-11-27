# Tasks

## 1. Route-held return focus

- [x] 1.1 Card route `focusRow`; appeal back routes carry the card's `back` and `focusRow`; delete CardDetail's module `returnFocus`; tests (Appeals/History focus, Library → card → appeal → ← Library row, Session summary kept)
- [x] 1.2 Study route `focusMissed`; delete StudySummary's module `openedMissed`; update the missed-card test

## 2. Keyboard and screen-reader fixes

- [x] 2.1 DeckNav treeitem `aria-describedby` (count, unit, badge); test
- [x] 2.2 `useInlinePanel` optional `trigger`, never a trigger inside the panel; InlineForm passes its trigger; CardDetail passes `panelTrigger` and drops the redundant refocus; DeckPane Esc-on-Delete test; keyboard.test
- [x] 2.3 Focus after the setup wizard's Finish (App); App test
- [x] 2.4 Calibration Discard guarded while Accept is busy; tests for busy second presses (Setup, Calibration)
- [x] 2.5 McqOptionsEditor passes its Fix button to `onFixQuestion` (Author, CardDetail use it); NotesDrafts Tab order through the last Discard

## 3. Tidy-ups and tests

- [x] 3.1 Library tests: bulk picker focus between Escs, flash Dismiss focus on the pane heading (App level); DeckPicker `shown` → `isShown`; stale comments
- [x] 3.2 e2e walkthrough tidy-ups (landing spots, Study guard wait, 12-card cap message, Review questions, no `app` param); run `npm run e2e`
