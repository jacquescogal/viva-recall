# Proposal

## Why

With many nested decks, finding one in the Library's deck navigation panel means expanding branch after branch. A
search box in the panel that narrows the tree to matching decks lets the user jump straight to a deck by name or path.

## What Changes

- Add a labelled search box at the top of the deck navigation panel. It searches deck names only (or full paths when
  the query contains "/"), using the same matching rules as the deck picker. Card search stays in the content pane.
- While the box has text, the panel lists the matching decks together with their ancestors, in tree order, with the
  ancestors shown expanded and the matching decks highlighted. Hidden (archived, with "Show archived" off) decks are
  not searched.
- Arrow Down / Up move a highlight through the matching decks; Enter selects the highlighted deck (or the first match
  when none is highlighted), making it the current deck so the content pane shows it. Escape clears the search.
- Clearing the search (Escape or emptying the box) restores the expand/collapse state from before the search: the
  search never changes the remembered expansion.
- When nothing matches, the panel says "No decks match".

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `library`: adds a requirement for searching decks in the deck navigation panel.

## Impact

- `src/renderer/src/deckNav.ts` (pure search rows and highlight helpers) and `deckNav.test.ts`.
- `src/renderer/src/components/DeckNav.tsx` (search box, keyboard handling, highlighted results, empty message).
- `src/renderer/src/screens/Library.tsx` (wiring only: holds the query and passes search rows in).
- `src/renderer/src/styles.css` (search box and highlight styles).

## Assumptions

- The query is held by the Library screen for as long as it is open; it is not kept with the persisted Library
  filters, so it resets when the user leaves the Library.
- While searching, the ancestors are shown expanded with a static indicator rather than an expand/collapse button,
  so the search cannot alter the remembered expansion.
- Arrow keys move through the matching decks only (ancestors are context and remain clickable), so Down from the search
  box reaches the first match, as the acceptance criteria require. The highlight stops at the first and last match.
- Selecting a deck from the results keeps the search in place; it does not clear it.
- Escape on an empty search box is left for other handlers.
