# Proposal

## Why

Learners want to group cards across decks (for example by chapter or by topic such as `formula`) without moving them. Cards have no tags today, so the Library cannot filter on them and imports cannot carry them. This change adds the tags engine that later work (tag import, the Library tag filter, tag fields in the editor and card detail) builds on.

## What Changes

- Each card gets a set of flat tags. Tags are case-insensitive (`Ch-4` and `ch-4` are the same tag), keep the first spelling a card was given, contain no whitespace, are at most 40 characters long, and a card has at most 20. `bio::cells` is one literal tag, not a hierarchy.
- A shared tag module parses a whitespace-separated tag text and normalises tag lists with readable errors, so the main process, importers and the renderer apply the same rules.
- Cards carry their tags (sorted) wherever cards are read.
- New operations to set, add and remove tags on one or more cards, each all-or-nothing, and to list every tag with how many cards carry it.
- New IPC channels `cards:setTags`, `cards:addTags`, `cards:removeTags` and `tags:list`.
- Duplicating a card copies its tags; deleting a card removes them.
- Database migration 18 `card_tags` adds the tag table.

## Capabilities

### New Capabilities
- `card-tags`: storing, editing and listing the flat, case-insensitive tags on cards.

### Modified Capabilities
<!-- none: duplicate/delete behaviour for tags is specified in card-tags -->

## Impact

- Database: new `card_tags` table (migration 18).
- `src/shared/tags.ts` (new), `src/main/services/tags.ts` (new), `src/shared/types.ts` (`Card.tags`), `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/main/context.ts`, `src/main/db/repo.ts`, renderer test fixtures. The renderer fake API (`src/renderer/src/testing/api.ts`) and preload are typed from `CHANNELS`, so they pick up the new channels without edits.
- No UI yet; later tasks add tag fields and the Library filter.

## Assumptions

- Case-insensitivity is ASCII-only (`A`–`Z` fold to `a`–`z`), matching SQLite's `lower()` that the unique index uses, so the database and the shared module always agree on which tags are the same. Non-ASCII letters in different cases stay distinct tags.
- Tag lists sort case-insensitively (ASCII folding), then by code unit, so the order is stable for the same tags.
- When cards spell one tag differently, `tags:list` shows the spelling used by the most cards (ties: the first in sort order).
- `tags:list` counts every card, including cards in archived decks; filtering by deck state is left to callers.
- Adding a tag a card already has (in any case) keeps the card's existing spelling. Removing matches case-insensitively.
- Setting, adding or removing tags updates the card's `updated_at`, as suspending and burying do.
- Blank entries in a tag list are ignored rather than refused.
