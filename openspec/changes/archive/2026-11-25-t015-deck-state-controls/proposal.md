# Proposal

## Why

T-014 gave decks a state (active, inactive, archived) with inherited effective states, but there is no way to set it from the app, and nothing on screen shows it. Users need to put a deck away (archive), pause it (inactive) and bring it back (unarchive) from Manage decks, see which decks are inactive or archived, and still be able to look at an archived deck's cards in the Library (R-005). The T-014 review also asked that Manage decks see archived decks (so delete and rename behave predictably) and that every study rating path refuse cards in archived decks, now that a deck can be archived in the middle of a session.

## What Changes

- **Manage decks** lists every deck, archived ones included, so roll-up counts, subdeck counts in the delete dialog and name clashes cover archived decks too. Each deck gets a state control (Active / Inactive / Archive) or, when archived, an Unarchive button, and a badge for an inactive or archived state, saying when the state is inherited from a parent deck.
- **Deck pickers** (Study, Write, Library, card detail, import) keep hiding effectively archived decks and dim effectively inactive decks, marking them "inactive".
- **Library** gets a "Show archived" toggle, kept with the other filters. When it is on, archived decks are offered in the deck filter and their cards are listed, with the deck marked archived in the picker and in each row's deck column. Turning it off drops archived decks from the selection.
- **Import into an archived deck**: after an import that put cards into an effectively archived deck, the Library turns on "Show archived" and the flash names the archived decks, so the imported cards are not silently hidden.
- **Name clash with an archived deck**: the "already exists" message says when the existing deck is archived.
- **Study guard**: manual rating, self-rating and the one-tap Easy upgrade are refused, recording nothing, for a card whose deck is effectively archived (submit already was).
- Backend: `cards:list` accepts `{ includeArchived }` so the Library can fetch archived decks' cards.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: Manage decks panel (archived decks listed, state badges), deck state control, picker dimming, archived decks in deck lists, archived name clash message, rating guard.
- `library`: Show archived toggle, filters persistence, import into an archived deck.

## Impact

- Main: `src/main/db/repo.ts` (`listCards` option, archived clash message), `src/main/services/study.ts` (shared archived guard), `src/main/ipc.ts`, `src/shared/ipc.ts`.
- Renderer: `components/DeckPicker.tsx` (`includeArchived`, dimming, badges), `screens/Library.tsx` (Manage decks state control and badges, Show archived, import flash), `libraryFilter.ts`, `librarySelection.ts` (filters key), new pure module `deckStates.ts`, `styles.css`.

## Assumptions

- **State control shape**: a deck whose own state is active or inactive shows a small Active / Inactive / Archive selector; a deck whose own state is archived shows an "Unarchive" button instead, which sets it to active. A deck archived only through its parent shows the inherited badge and keeps its selector; it is unarchived by unarchiving the parent.
- **Badges** use the effective state: own state → "Inactive" / "Archived"; inherited → "Inactive · from <parent path>" / "Archived · from <parent path>", naming the nearest ancestor whose own state causes it.
- **Pickers dim by effective state**: a subdeck of an inactive deck is dimmed too. Dimmed decks stay selectable.
- **Library with Show archived on and no deck selected** lists every card, archived included; inactive decks' cards are always listed (human-confirmed).
- **Marking archived decks in the Library**: archived decks are marked in the deck filter (rows and chips) and with an "archived" tag next to the deck path in each card row; there is no separate banner.
- **Import into an archived deck** (review SHOULD item): rather than offering to unarchive, the Library turns on Show archived and the flash adds "· <path> is archived" (or "are archived"), which shows the imported cards and explains why the deck is otherwise hidden. Unarchiving stays in Manage decks.
- **Manage decks' move targets**: the delete dialog's "Move cards" picker and the "Move to…" picker keep hiding archived decks, like other pickers; "Move cards" is offered only when a non-archived deck outside the subtree exists.
- **Rating guard placement**: the guard lives in the study service (shared helper), not the scheduler, because appeal overrides also go through the scheduler and remain allowed for history in archived decks.
- **Appeals** on marks in archived decks are unchanged by this task.
