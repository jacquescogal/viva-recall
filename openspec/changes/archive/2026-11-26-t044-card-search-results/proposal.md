## Why

The S-012 e2e screenshots of the Library deck panel showed two problems with card search. Searching
"ribosome" put "No decks match" above the CARDS results, which reads as if nothing was found. And the card
snippets kept only ~10 characters before the match ("…to the ribosome?"), so the question couldn't be
recognised.

## What Changes

- The panel's empty-state line shows only when neither decks nor cards match, and reads "No matches". When only
  cards match, just the card results are shown.
- Each card result line (question, answer, option) is shown on up to two lines, clamped with an ellipsis.
- Snippets start at the beginning of the text when the match ends within what two lines can show; otherwise they
  keep a word-aligned lead of about 40 characters, marked "…", so the highlighted match stays fully visible in the
  240px panel. Short text is shown whole. Cuts still never split an emoji.
- The e2e card-search check asserts each highlight is inside its two-line box and the panel's visible width, and
  that "No decks match"/"No matches" is absent while cards match.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `library`: the panel's no-match message and the card snippet requirement.

## Impact

`src/renderer/src/deckNav.ts`, `src/renderer/src/components/DeckNav.tsx`, `src/renderer/src/styles.css` (deck-nav
block), `e2e/run.mjs` (card-search check), unit and component tests.

## Assumptions

- "What two lines can show" is taken as 52 characters (the 240px panel fits ~31 characters of 13px text per line;
  the margin covers word wrapping). Past that the lead is 40 characters, shrinking for long queries so lead and
  match still fit in 52, but never below 10.
- "No matches" appears once the card search has answered with no hits, not while it is still pending, so it doesn't
  flash before card results arrive. If the card search fails, no message is shown.
