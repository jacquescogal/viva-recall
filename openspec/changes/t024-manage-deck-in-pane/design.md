# Design

## Context

See proposal.md (Why). After T-022 the Library keeps its current deck in the app-level `LibraryFilters.deckId` and the
panel's expanded decks in `libraryExpanded`. `ManageDecks`/`DeckRow` in `Library.tsx` holds every deck action. Each action
works out its own facts (direct subdecks, archived subdecks, own cards from rolled-up stats, the excluded subtree) inline.
Deck IPC calls emit `cardsChanged`, so `useDecks` reloads by itself.

## Goals / Non-Goals

- Goals: a header component for the current deck that T-023 can extend with sections and a breadcrumb. Pure,
  tested logic for the header facts and for the selection/expansion after each action.
- Non-goals: clickable breadcrumb segments, pane sections (T-023), deck-name search (T-025), any main-process change.

## Decisions

- **`deckPane.ts` (pure)**:
  - `deckFacts(decks, stats, deckId)` returns path, parent path, direct and archived subdeck counts, own cards,
    non-target ids (the subtree) and the count of other move targets. It is lifted from `ManageDecks` unchanged in
    meaning, so the delete dialog behaves the same.
  - `afterCreate`, `afterMove` and `afterDelete` return the next `{ deckId, expanded }`.
    - Create and move expand down to the deck's parent through `expandTo`, with the created or moved deck patched
      into the list. That way they do not depend on the `decks:list` reload having arrived.
    - Delete selects the parent and drops the removed ids from `expanded`.
  - The alternative was keeping the logic inline in the component. That was rejected because there is no renderer
    test harness.
- **`DeckPane.tsx`**: `DeckHeader` renders the title (path, shortened with the full path as tooltip), the badge and
  counts, the action buttons and the open form. Which form is open (`rename | subdeck | move | delete | newdeck`) is
  lifted into `Library.tsx` together with `import`, so a single `panel` state keeps them one at a time. The header takes
  `actions` children so Library can put Import/Export next to the deck actions.
- **Import**: `importDefaults(currentDeckId, showArchived)` in `deckPane.ts` gives `ImportPanel` its starting
  `fallbackDeckId` (the current deck) and `includeArchived` (so the picker keeps an archived current deck instead of
  dropping it as unknown). It is tested together with the import plan, which assigns that deck to cards that name none.
- Selecting another deck resets an open deck form, but leaves the import panel open.

## Risks / Trade-offs

- [The deck list reload races the post-action selection] → selection uses ids only; `currentDeck` already treats an
  unknown id as All decks only once decks have loaded, and the created deck's id appears with the reload.
- [Archiving the current deck with Show archived off] → the existing `currentDeck` fallback moves the view to its nearest
  listed ancestor, as for any hidden archived deck.
