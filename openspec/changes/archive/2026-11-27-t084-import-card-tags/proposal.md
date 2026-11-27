# Proposal

## Why

Cards can carry tags now, but importing a file drops them and exporting a deck leaves them out, so a learner who moves cards in or out of the app loses the labels they rely on. Plain-text note exports already name a tags column in their header lines, and CSV files often have a `tags` column; both should become card tags.

## What Changes

- The column mapping gains an optional tags column. It is guessed from the tags column named in a plain-text note export's header lines, or from a header row column named `tags`, and the user can change it in the import panel like the other columns. A mapped tags column is no longer marked as metadata.
- Each row's tags cell is split on whitespace and checked by the tag rules. A tag that breaks a rule (for example one longer than 40 characters) is dropped from that row instead of refusing the row; tags beyond the 20-per-card limit are dropped too.
- The preview reports how many distinct tags will be imported and how many were dropped, and its sample shows each card's tags.
- Importing, in either mode, saves each card's tags in the same transaction as the cards and decks.
- CSV export adds a `tags` column (space-separated) when any exported card has tags, so an export imports back with the same tags. Exports of untagged cards are unchanged.
- The import panel offers a **Tags** column choice, reachable and changeable from the keyboard, in the existing Tab order after **Options**.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `card-import-export`: column mapping includes a tags column; the preview counts tags; the atomic import includes tags; CSV export writes a tags column.
- `card-tags`: imported cards carry their row's tags, with invalid tags dropped per row.

## Impact

- `src/shared/types.ts`: `ImportMapping.tags`, `ImportCard.tags`, `ImportPlan.tags` (distinct and dropped counts).
- `src/shared/ipc.ts`: the import mapping schema accepts `tags`.
- `src/main/import/plan.ts`: tags mapping guess and a reusable per-row tag parser (`rowTags`); `src/main/import/csv.ts`: optional `tags` column.
- `src/main/services/cards.ts`: import writes tags; export passes them to the CSV writer.
- `src/renderer/src/screens/ImportPanel.tsx`: Tags column choice, tag counts and a Tags column in the sample.
- Tests: plan, csv, card import service, and an import panel component test; one new e2e screenshot of the import preview with tags.

## Assumptions

- Tags beyond the 20-per-card limit are dropped (the first 20 in file order are kept) and counted with the invalid ones, rather than skipping the whole row; a row is never refused for its tags.
- The dropped count covers only cards that will be imported (skipped rows are not counted), as the media-removed count does.
- A tags cell is read as plain text even in an HTML export: tags never carry markup, so it is only split on whitespace.
- Import writes tags with the repository's tag insert inside the import transaction rather than through the tag service, whose edits each open their own transaction and announce a change per call; the import already announces one change at the end.
- A user-chosen mapping without a `tags` key means no tags column, the same as `null`, so callers that predate tags keep their behaviour.
- The `tags` column is added to the end of the export header only when some exported card has tags, so untagged exports stay byte-for-byte as before.
