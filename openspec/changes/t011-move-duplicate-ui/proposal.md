# Proposal

## Why

The backend can move cards between decks and duplicate a card (T-010), but nothing in the app exposes it, so reorganising decks (R-003) still means deleting decks or retyping cards. Users need to select cards in the Library and move them in one go, and to move or duplicate a single card from its page.

## What Changes

- Library rows get a checkbox, and the table header a select-all checkbox that selects (or clears) every card currently shown. The selection is cleared when the deck, search or attention filters change, and after a move.
- The Library toolbar gets a "Move to…" bulk action, disabled when no rows are selected. It opens the single-select deck picker; choosing a deck moves the selected cards there and shows the flash "Moved N cards to <deck path>".
- CardDetail shows the card's deck and gets "Move to…" and "Duplicate" buttons next to Delete, for free-text and multiple-choice cards alike. Duplicate offers a target deck that defaults to the card's own deck and opens the new card.
- Author: in multiple-choice mode with no deck chosen, the hint next to Submit starts with "Choose a deck" instead of staying silent about the disabled button.
- Backend follow-ups from the T-010 review: duplicating a card that no longer exists fails with a user-facing sentence instead of "card not found"; the move's existence check uses each update's row count instead of a lookup per card; a test covers moving cards to the deck they are already in.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `library`: adds row selection and the bulk "Move to…" action with its flash message.
- `card-authoring`: adds Move to… and Duplicate on the card page, and the "Choose a deck" hint when writing a multiple-choice card.

## Impact

- `src/renderer/src/screens/Library.tsx`, `src/renderer/src/screens/CardDetail.tsx`, `src/renderer/src/screens/Author.tsx`, `src/renderer/src/styles.css`, and an `autoOpen` option on `src/renderer/src/components/DeckPicker.tsx` so a picker shown by "Move to…" opens its list at once.
- New pure module `src/renderer/src/librarySelection.ts` with unit tests.
- `src/main/db/repo.ts` (`moveCards`, `duplicateCard` error text) and `src/main/db/decks.test.ts`.
- No IPC, schema or migration changes. `src/renderer/src/api.ts` needs no change: `call` is already typed from the handlers.

## Assumptions

- Choosing a deck in the Library's "Move to…" picker performs the move straight away (no extra confirm), as in the acceptance wording "Move to… > Biology". Moving is non-destructive and can be undone by moving back.
- When every selected card is already in one deck, that deck is left out of the Move picker; on the card page the card's own deck is left out. The duplicate picker includes the card's own deck, which is the default.
- The flash names the deck by its full path ("Science / Biology") when it is nested, and uses "card" for a count of 1.
- Select-all acts on the shown cards only; cards hidden by filters are never selected. Changing a filter clears the selection rather than keeping hidden selections, so a move never touches cards the user can't see.
- After moving a card from its page, the page stays open and shows the new deck; after duplicating, the copy's page opens with the same back target.
- The "Choose a deck" hint is shown only in multiple-choice mode, where the hint slot already explains why Submit is disabled; free-text mode keeps its current hint.
