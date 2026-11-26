## Why

Review of `t041-card-text-search` found that a card match's snippet kept up to 30 characters before the match, but the 240px deck panel shows only about 32–35 characters per line before the ellipsis. For long questions the highlighted match was cut out of view (for example "water" in "What is the boiling point of water?"). Smaller gaps: flipping "Show archived" could briefly show the previous setting's results, a query with doubled spaces lost its highlight, and the search box carried a long tooltip.

## What Changes

- Snippets keep a short lead before the match (at most 10 characters, "…" when cut) and a longer trail after it (up to 40), so the highlighted match starts within the first visible characters of the line.
- The highlight ignores runs of whitespace in the query, as it already does in the card text.
- Card results are shown only when they belong to the current query and "Show archived" setting. When cards change, the shown results stay until the refetch replies (refetches are throttled while changes keep arriving).
- Snippet cuts never split an emoji or other surrogate pair.
- The panel search box drops its tooltip; the placeholder "Search decks and cards" is the only hint.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `library`: new requirement "Match visible in card snippets".

## Impact

`src/renderer/src/deckNav.ts`, `src/renderer/src/components/DeckNav.tsx` and their tests (`deckNav.test.ts`, `screens/Library.test.tsx`).

## Assumptions

- The "/" full-path hint is dropped from the tooltip. Path search is an extra for users who already know their deck paths, and it is described in the spec. No other control in the panel needs the hint to be found.
