# Design

## Context

The panel search (`searchRows` in `deckNav.ts`) filters the already-loaded deck list in the renderer, so it is synchronous. Cards are also loaded in the renderer for the content pane, but card search is meant to run in the main process so it scales and does not depend on what the pane loaded. Cards store multiple-choice options as JSON in `cards.options_json` (`{ options: string[], correct: number }`); `answer` already holds the correct option's text. Deck effective states come from the recursive `EFFECTIVE_CTE` in `repo.ts`.

## Goals / Non-Goals

**Goals:**
- Card matches in the panel without slowing down deck-name matches.
- Literal matching of `%`, `_` and `\` in the query.
- One round trip per settled query, with stale responses ignored.

**Non-Goals:**
- Changing the content pane's keyword search.
- Ranking, stemming or Unicode case folding.
- Keyboard navigation into card results.

## Decisions

- **LIKE with escaping, not FTS5.** The query is escaped (`\` → `\\`, `%` → `\%`, `_` → `\_`) and wrapped as `%q%` with `ESCAPE '\'`. A full scan over a few thousand cards' short text is well under a millisecond-to-few-ms in SQLite, and substring semantics match the deck search users already know. FTS5 would need a trigram tokenizer for substring matches, a migration, and triggers to keep the index in sync — more moving parts for no visible benefit at this size.
- **Options via `json_each`.** MCQ option text is matched with `EXISTS (SELECT 1 FROM json_each(options_json, '$.options') WHERE value LIKE …)`, so JSON keys and punctuation never match. Which option matched is worked out in JS for the ≤ 50 returned rows.
- **Count with a window function.** `COUNT(*) OVER ()` returns the total match count alongside the first `limit` rows, so `more = total - hits.length` needs no second query.
- **Archived filter in SQL.** Unless `includeArchived`, rows are joined to `eff` and kept only when `rank < archived`, the same rule as `listCards`.
- **Debounce and staleness in a hook.** `useCardSearch(query, includeArchived, version)` in `DeckNav.tsx` waits 200 ms after the last keystroke, then calls `cards:search`; a request counter drops responses for an older query. It re-runs when cards change (`cardsVersion`) or Show archived flips.
- **Grouping and snippets are pure helpers** in `deckNav.ts` (`groupCardHits`, `textSnippet`) so they are unit-testable; the component only renders them.
- **IPC grouping.** `cards:search` sits with the other `cards:*` channels in both `src/shared/ipc.ts` and `src/main/ipc.ts`, next to `cards:export`, to keep merges with parallel tasks simple.

## Risks / Trade-offs

- [ASCII-only case folding in LIKE] → documented assumption; non-ASCII users can type the exact case.
- [Full scan on every settled query] → debounced and capped; revisit with FTS5 if libraries grow to tens of thousands of cards.
- [Long panel] → results capped at 50 with a "more" count; snippets are clipped around the match.
