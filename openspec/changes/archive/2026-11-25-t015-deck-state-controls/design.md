# Design

## Context

T-014 added `decks.state`, `effective_state` on every `Deck`, `decks:setState`, `decks:list [{ includeArchived }]`, and an unfiltered `listCards()` that hides effectively archived decks' cards. Renderer deck lists all come from `useDecks()` in `DeckPicker.tsx`, which calls `decks:list` with no options, so archived decks are already hidden from every picker and from Manage decks.

## Decisions

### Backend
- `Repo.listCards(deckId?, { includeArchived })`; `cards:list` accepts an optional second argument `{ includeArchived }` (a union of tuples, like `decks:list`, because zod tuples reject a missing trailing element).
- `Repo.deckName` looks up the clashing deck's id; when it is effectively archived, `DeckNameTaken` gets `archived = true` and the message ends "… already exists (archived)". The rare race path through the unique index keeps the plain message.
- `StudyService` gets one private `assertStudyable(cardId)` used by `submit`, `manualRate`, `selfRate` and `upgradeEasy` (which resolves the log entry's card first). The scheduler is left alone because appeals also call `Scheduler.override`.

### Renderer
- `useDecks({ includeArchived })` passes the option to `decks:list`. Manage decks uses `includeArchived: true`; `DeckPicker` gets an `includeArchived` prop (default false), which the Library's deck filter sets from the Show archived toggle. The existing "drop selections whose deck no longer exists" effect then removes archived decks from the selection when the toggle goes off, and from Study/Write selections when a deck is archived.
- New pure module `src/renderer/src/deckStates.ts` (unit-tested):
  - `stateBadge(deck, decks)` → `null` or `{ state, from?: path }`, where `from` is the nearest ancestor whose own state equals the deck's effective state when the deck's own state differs.
  - `badgeText(badge)` → "Archived", "Inactive · from Biology", …
  - `stateChoices(deck)` → `'unarchive'` for an own-archived deck, otherwise the select options.
  - `pickerMark(deck)` → `'inactive' | 'archived' | null` from the effective state.
  - `archivedPaths(deckIds, decks)` for the import flash.
- `LibraryFilters` gains `showArchived`. `filterCards` drops cards in effectively archived decks unless `showArchived`; the Library always fetches `cards:list` with `includeArchived: true` and loads decks with archived included, so filtering stays one pure function. The header count uses the archive-filtered list. `filtersKey` includes `showArchived`, so toggling resets the row selection.
- Manage decks counts move targets (`otherDecks`) among non-archived decks only, matching the move-target picker, which keeps hiding archived decks.
- Import: `onImported` checks the received deck ids against the full deck list; if any is archived it sets `showArchived: true` and appends "· <paths> is/are archived" to the flash. This is a few lines in `Library.tsx`, leaving `ImportPanel.tsx` untouched (T-009 works there).

## Risks

- Fetching archived cards in the Library always costs a little more memory; card counts are small enough.
- `App.tsx` keeps calling `cards:list` without the option, so its own uses are unchanged.
