# Proposal

## Why

The human asked for the whole app to be navigable with just the keyboard. Six reviews of the keyboard work
(T-060..T-066) left a dozen small follow-ups: a few are real keyboard or screen-reader gaps (the deck tree hides card
counts and states from screen readers, an appeal's way back forgets where the card page came from, the Library opens
with nothing focused after the setup wizard, Esc on the deck Delete button can leave its confirmation open), and the
rest are module-level focus state, missing tests and walkthrough robustness.

## What Changes

- Deck tree entries keep their path as the name and get their card count and any Inactive/Archived state as their
  accessible description.
- An appeal opened from a card's page goes back to that card page with the card's own Back destination, so
  "← Library" still returns to the card's row and "← Session summary" is still offered after an appeal.
- The card page's "focus this row after the appeal" memory and the Study summary's "focus this missed card" memory
  move from module variables into route fields (`focusRow` on the card route, `focusMissed` on the study route).
- After the setup wizard's Finish, focus lands on the first screen's heading (Library or Calibration).
- `useInlinePanel` takes an optional explicit trigger, and never records an element inside the panel as its trigger,
  so Esc on the deck Delete button closes a confirmation whose type-to-confirm field took focus first.
- Calibration: Discard is ignored (and marked unavailable) while Accept thresholds is saving.
- McqOptionsEditor hands its "Fix with assistant" button to `onFixQuestion`, so the rework chat's opener is not taken
  from `document.activeElement`.
- Tidy-ups: drop CardDetail's redundant deck-list refocus and page-level panel trigger copy now that DeckPicker
  returns focus to its button; rename DeckPicker's `shown` helper to `isShown`; fix a stale comment.
- Tests: bulk Move to… picker focus between its two Escs, Library flash Dismiss focus, busy Test connections /
  Run calibration second press, NotesDrafts Tab order to the last Discard.
- e2e keyboard walkthrough robustness: no ring probe clone for landing spots, a state wait instead of the fixed
  400 ms Study sleep, the 12-card cap named in its failure, `tabToButton` for Review questions, no unused `app` param.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: new requirements for deck tree entry descriptions; the card page keeping its Back
  destination after an appeal; bulk picker focus between Escs; focus after the setup wizard's Finish; Esc on an inline
  panel's trigger when a field inside took focus first; Calibration Discard while Accept is working (existing
  requirements unchanged).
- `library`: Back from a card returns focus to its row also after an appeal was opened from the card page.

## Impact

- Renderer: `App.tsx` (route fields, focus after setup), `CardDetail.tsx`, `StudySummary.tsx`, `Study.tsx`
  (passes the route field through), `DeckNav.tsx`, `Library.tsx` (comment), `components/keyboard.tsx`
  (`useInlinePanel` option), `DeckPane.tsx`, `DeckPicker.tsx`, `McqOptionsEditor.tsx`, `Author.tsx`,
  `Calibration.tsx`, plus their tests.
- `e2e/run.mjs` keyboard walkthrough (still keyboard-only).
- No main-process, IPC or data changes.

## Assumptions

- `Study.tsx` is not in the task's path list, but the study route's `focusMissed` has to pass through it to the
  summary; the change there is one prop.
- Item (4) of the task (bulk picker focus after the first Esc) is already fixed by T-062's DeckPicker, which puts
  focus on its own button when its list closes; this change only adds the test.
- The optional Ctrl/Cmd+A gating in the picker is already in place (`listKeys` requires an empty search box or a
  keyed highlight), so it is left as is.
- The tree entry description reads "<count> card(s)" followed by the state badge text; the word "cards" comes from a
  hidden span referenced by `aria-describedby`, so the visible count stays a bare number.
