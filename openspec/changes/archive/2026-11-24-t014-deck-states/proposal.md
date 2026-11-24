# Proposal

## Why

Learners accumulate decks they are not studying right now (a finished course, a subject on hold). Today every deck takes part in "all decks" study, due counts and statistics, and the only way to get a deck out of the way is to delete it and lose its history. Decks need a state: active, inactive (paused) or archived (put away), with subdecks inheriting the strictest state above them (R-005).

## What Changes

- Migration 7 adds a `state` column to decks: `active` (default for every existing and new deck), `inactive` or `archived`.
- A deck's **effective state** is the strictest of its own state and every ancestor's (archived > inactive > active). Decks returned to the renderer carry both their own state and their effective state.
- A new IPC channel sets a deck's own state (no UI yet; the controls come in T-015).
- An empty deck selection ("all decks") in study, study-ahead, the Study screen statistics (due count, progress, forecast, due next) resolves in the main process to the effectively active decks only. The Study screen now sends an empty selection instead of every deck id.
- Explicitly selecting a deck expands it to the subdecks that share its effective state: an active deck brings its active subdecks, an inactive deck brings its non-archived subdecks. Effectively archived decks are never studied, even when selected, and study refuses to mark their cards.
- Per-deck due counts in deck pickers follow the same expansion; an archived deck shows no due cards. Card counts still include every subdeck.
- Listing decks omits effectively archived decks unless `includeArchived` is set. The Library's unfiltered card list omits cards in effectively archived decks. Import still matches deck names against every deck, archived included.
- The forecast day breakdown labels each deck with its full path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: new requirements for deck states, effective state, setting a state, listing decks without archived ones, and per-deck due counts that respect state; "Deck counts include subdecks" is narrowed for due counts.
- `review-scheduling`: "Due queue" (empty selection = effectively active decks) and "Selected decks include their subdecks" (subdecks with a different effective state are left out; archived decks are never studied).

## Impact

- `src/main/db/migrations.ts` (migration 7), `src/main/db/repo.ts` (state column, effective state, selection resolution, listDecks/listCards/deckStats filters, setDeckState).
- `src/main/services/study.ts`, `src/main/services/studyStats.ts` (resolve the selection through the new rules).
- `src/main/ipc.ts`, `src/shared/ipc.ts`, `src/shared/types.ts` (`DeckState`, `decks:setState`, `decks:list` options).
- `src/main/services/cards.ts` (import/export name lookups include archived decks).
- Renderer: `Study.tsx` sends an empty selection for "all decks"; `StudyStats.tsx` labels forecast rows by full path.

## Assumptions

- **Library "all decks"**: the human-confirmed semantics say inactive decks stay visible and only archived decks are hidden from the Library by default, so the Library's unfiltered list excludes only effectively archived decks (not inactive ones). The Library's own subdeck expansion (`descendantIds`) works on the deck list, which no longer contains archived decks, so archived subdecks drop out of a parent filter there too.
- **Selecting an active parent**: its inactive or archived subdecks (and everything under them) are left out, because their effective state differs; the user can still select an inactive subdeck explicitly. Selecting an inactive deck includes its inactive subdecks but never archived ones.
- **study-stats spec**: "Statistics follow the deck selection" says an empty selection means all decks; this change defines "all decks" as the effectively active decks in the deck-management spec rather than editing the study-stats capability, which is outside this task's capabilities. The per-card time estimate (`perCard`) keeps using recent answers across all decks.
- **Moving a deck** under an archived or inactive parent changes its effective state immediately; its own state is unchanged.
- **Deleting** is unaffected by state: archived decks can still be deleted with the existing modes.
