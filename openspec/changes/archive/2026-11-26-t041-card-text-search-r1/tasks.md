## 1. Fixes

- [x] 1.1 `textSnippet`: short lead (≤ 10 chars, "…" when cut) and longer trail (40); normalise query whitespace like the text; verify with `deckNav.test.ts` cases for a match more than 30 characters into a long question (visible lead ≤ 13 chars) and a doubled-space query
- [x] 1.2 `useCardSearch`: only return results whose query and includeArchived match the current inputs; verify with a fake-timers Library test where two queries resolve out of order
- [x] 1.3 Drop the panel search box's `title` tooltip; verify the Library tests still find it by label

- [x] 1.4 Keep results across card changes: key results on query and Show archived only, number requests, throttle refetches on cards version changes; verify with a Library test bumping the cards version (old results stay until the new reply, then are replaced)
- [x] 1.5 Never split a surrogate pair at a snippet cut; verify with a `deckNav.test.ts` emoji case

## 2. Checks

- [x] 2.1 Run npm test, typecheck and lint
