# Proposal

## Why

Two card-search edge cases left over from the deck panel's card search (R-021):

- A card snippet keeps at least 10 characters of lead before the match. For a query longer than about 41
  characters that lead pushes the end of the highlight past the snippet's two-line clamp, so part of what the user
  typed is hidden.
- When `cards:search` fails (an IPC error), the search hook yields nothing, so with no deck match the panel shows
  nothing at all and the user can't tell a failure from a search still on its way.

## What Changes

- `textSnippet`: when the match leaves less room in the two-line budget than the 10-character minimum lead, the
  snippet drops the lead to just "…" and starts at the match, so the whole highlight stays visible. Shorter matches
  keep today's word-aligned lead.
- `useCardSearch` reports a failed search for the current query (`'failed'`) instead of nothing, and the panel shows
  the single line "Search failed" where card matches go. Deck matches still show; a later successful search for the
  same or another query replaces the line with results or "No matches". Numbered requests, debounce, stale results
  kept while cards change, and "No matches" only after an empty answer stay as they are.

## Capabilities

### New Capabilities

### Modified Capabilities
- `library`: new "Long matches visible in card snippets" and "Card search failure line" requirements.

## Impact

- `src/renderer/src/deckNav.ts` (`textSnippet`) and its unit tests.
- `src/renderer/src/components/DeckNav.tsx` (`useCardSearch`, the panel) and `src/renderer/src/screens/Library.test.tsx`.
- `e2e/run.mjs`: the card-search check also searches a 47-character query that ends past the two-line budget.

## Assumptions

- The two-line budget stays the existing `fit` of 52 characters; "the match nearly fills the budget" means the room
  left for a lead (`fit - 1 - match length`) is below the old 10-character floor. The T-044 unit test that asserted a
  10-character floor for a 44-character query now asserts the lead is just "…" (the floor was the bug).
- A failed refetch for changed cards replaces the shown results with "Search failed" (they may be stale); while a
  refetch is still on its way the old results stay, as before.
- "Search failed" is shown wherever card matches would go (below the deck list), whether or not decks match, with no
  other helper text.
