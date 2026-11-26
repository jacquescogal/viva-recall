# Tasks

## 1. Snippet

- [x] 1.1 Drop the snippet lead to "…" in `textSnippet` when the match leaves less than 10 characters of room
- [x] 1.2 Unit tests for 45+ character queries late in a long question (whole highlight within the budget)
- [x] 1.3 e2e card-search check covers a 47-character query (highlight inside the two-line box)

## 2. Search failure

- [x] 2.1 `useCardSearch` returns `'failed'` for a failed search of the current query; panel shows "Search failed"
- [x] 2.2 Component tests: failure with no deck match, deck matches still listed, later success replaces the line
- [x] 2.3 Run tests, typecheck and lint
