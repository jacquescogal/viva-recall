# Design

## Context

Cards live in `cards`; every card read goes through `Repo.card()` from a handful of `SELECT c.*` queries (`getCard`, `listCards`, `listCardsSince`, `dueCards`, `examCandidates`). Bulk card changes (`setSuspended`, `setBuried`) use `updateEach`, which throws inside one transaction when an id names no card. IPC payloads are zod-checked in `src/shared/ipc.ts`; rules with readable messages (for example multiple-choice options) are checked in main instead. Several sprint tasks build on this one (tag import, Library filter, tag fields), so the shared API matters more than usual.

## Goals / Non-Goals

**Goals:** one place for tag rules shared by main, importers and renderer; tags on every `Card` without extra queries per card; all-or-nothing bulk edits.

**Non-Goals:** any UI; tag hierarchies; renaming or merging tags globally; per-deck tag counts.

## Decisions

### Storage: `card_tags(card_id, tag)` with indexes on `lower(tag)`
Migration 18 creates `card_tags(card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE, tag TEXT NOT NULL)`, a unique index on `(card_id, lower(tag))` and an index on `lower(tag)` for filtering and grouping. A row per tag (rather than a JSON column on `cards`) makes the case-insensitive uniqueness a database guarantee and lets later filters use the index. `deleteCard` still deletes tags explicitly, so it does not depend on the foreign-key pragma.

### Case folding is ASCII-only
SQLite's `lower()` folds only ASCII. `src/shared/tags.ts` exports `tagKey()` that folds the same way, so JS de-duplication, the unique index and `tags:list` grouping never disagree. Alternative: full Unicode folding via a stored key column computed in JS; rejected because the task fixes the index on `lower(tag)` and the mismatch would let the index reject what JS accepted.

### Shared module `src/shared/tags.ts`
- `TAG_MAX_CHARS = 40`, `TAGS_PER_CARD_MAX = 20`.
- `tagKey(tag)`: the comparison key.
- `normaliseTags(tags, { max })`: trims, drops blanks, refuses whitespace and over-long tags, drops case-insensitive duplicates keeping the first spelling, refuses more than `max` (default 20). Throws `TagError` with a readable message.
- `parseTags(text)`: splits on whitespace, then `normaliseTags`.
- `tagProblem(tags)`: the same check as a non-throwing `string | null`, for forms.
- `sortTags(tags)`: case-insensitive order (ties by code unit), used for `Card.tags` and the listing.
- `sameTag(a, b)`, `mergeTags(existing, added)` (existing spellings win; refuses more than 20), `TagError`, and the `TagCount` type returned by `tags:list`.
Characters are counted as code points so a tag of 40 emoji is allowed.

### Reading tags without N+1
A SQL fragment `tagsOf('c')` (`(SELECT json_group_array(tag) FROM card_tags WHERE card_id = c.id) AS tags_json`) is added beside `lapsesOf` to every `SELECT c.*` card query; `Repo.card()` parses and sorts it. One statement per list, the same pattern `lapses` already uses.

### TagService (`src/main/services/tags.ts`)
`setTags`, `addTags`, `removeTags` and `listTags` validate with the shared module first (so bad input changes nothing), then run their SQL in one `repo.tx`. Each first checks that every id names a card and throws `Some of these cards no longer exist` otherwise (the same message as `updateEach`). `addTags` computes each card's merged list and refuses if it would exceed 20; it inserts with `INSERT OR IGNORE`, so an existing spelling wins. Each successful edit calls `onChange(null)` (the cards-changed broadcast). The SQL lives in a `tags` section of `Repo` like other tables.

### IPC
`cards:setTags`, `cards:addTags`, `cards:removeTags` take `(cardIds, tags: string[])`; `tags:list` takes nothing and returns `TagCount[]` (`{ tag, count }`). Zod only bounds sizes loosely (ids 1–50 000, up to 1 000 strings of up to 1 000 characters) so rule breaks reach the service and get its readable message.

### `tags:list` spelling
Rows are grouped by exact spelling in SQL, then merged by `tagKey` in JS; the spelling with most cards wins, ties going to the first in sort order. Counts add up because a card holds a tag once.

## Risks / Trade-offs

- [Non-ASCII tags differing only in case are distinct] → Documented assumption; consistent everywhere.
- [Correlated subquery per card row] → Same cost model as `lapses`; uses the `(card_id, lower(tag))` index prefix.
- [Concurrent edits to repo.ts/types.ts by other tasks] → Edits are additive sections and fields only.

## Migration Plan

Migration 18 only creates a table and indexes; existing cards have no tags. Rolling back the app leaves an unused table.
