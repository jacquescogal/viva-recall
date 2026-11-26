## Context

`textSnippet` cut the same 30 characters on both sides of the match. The deck panel's card lines are single-line with ellipsis, so only the first ~32–35 characters are visible.

## Decisions

- **Asymmetric context**: `textSnippet(text, query, lead = 10, trail = 40)`. The lead is cut at a word boundary when one falls inside it, and gets a leading "…". It cuts only when the match is more than 12 characters in, so the match starts within the first 12 characters (an uncut lead can be 12; a cut one is "…" plus at most 10), visible even in the narrowest line. Cut points step off surrogate-pair boundaries, so an emoji is never split into a lone surrogate. The trail can run past the visible width; CSS ellipsis takes care of the rest.
- **Query whitespace**: the query is collapsed with the same `\s+` → " " rule as the text before searching. Matching in main is unchanged; it uses the trimmed query.
- **Stale results**: `useCardSearch` stores `{ q, includeArchived }` alongside the results and returns them only while both equal the current inputs, so a reply for an older query or the other Show archived setting never shows. Requests are numbered, and a reply is applied only if no later request's reply has been applied, so out-of-order replies can't replace newer results.
- **Changed cards don't hide results**: the cards version is not part of the key. When it changes, the previous results stay until the refetch replies. Version changes are throttled, not debounced: at most one refetch every 250 ms, so a stream of `cardsChanged` events (generation sends several per card) still refetches instead of postponing it forever. Query and Show archived changes keep the 200 ms debounce.
