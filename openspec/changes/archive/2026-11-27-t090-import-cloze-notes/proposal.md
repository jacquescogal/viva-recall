# Proposal: import cloze notes instead of skipping them

## Why

Plain-text note exports often hold cloze notes, and the import has skipped every one of them (counted as "cloze
notes skipped") because there was nowhere to put them. Cloze notes now exist in the app, so an imported cloze row
can become a cloze note with one card per gap number instead of being lost.

## What Changes

- `buildPlan`: a row that is a cloze note (its notetype contains "cloze", or its question holds `{{c<number>::`)
  becomes a planned cloze note. The passage is the cleaned question field (cleaning keeps the `{{cN::…}}` markup),
  the answer field becomes the note's extra (may be blank), and tags are read with `rowTags` as for other rows.
- A cloze row whose passage breaks the passage rules (for example an unclosed gap) is counted as invalid, with its
  line listed. A cloze row whose passage matches a cloze note that already has a card in its target deck, or an
  earlier cloze row with the same target deck, is counted as a duplicate.
- `ImportPlan.skipped` loses `cloze`; `ImportPlan` gains `clozeNotes` and `clozeCards`. `toImport` counts every
  card the import will create, cloze cards included.
- The import panel says e.g. "1 card and 2 cloze notes making 3 cards to import"; the invalid-rows note mentions
  passages that break the gap rules; sample rows for cloze notes say how many cards the note makes. The
  short-answer warning ignores cloze cards.
- `CardService.import` creates each cloze note and its cards in the import's transaction, sharing the cloze
  creation code with `createCloze`: generate mode queues each card after the commit, manual mode saves each card
  `ready`, manually marked and scheduled.
- `CardService.import` keeps each created card's id for its tags, and writes the import's tags in batches through
  `repo.insertTagsOn`, one call per distinct tag list.
- Repo: `listClozePassages()` lists each cloze note's passage with the decks its cards are in, for duplicate
  detection.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-import-export`: "Skipped rows" no longer skips cloze notes; "Import preview" reports cloze notes and their
  cards instead of a cloze skip count; "Short-answer warning" ignores cloze cards; new "Cloze rows on import".

## Impact

- `src/main/import/plan.ts` (+ tests), `src/main/services/cards.ts` (import, shared cloze creation),
  `src/main/db/repo.ts` (one additive query), `src/shared/types.ts` (`ImportPlan`, `ImportCard`),
  `src/renderer/src/screens/ImportPanel.tsx`, `src/main/services/cardImport.test.ts`, e2e import check.
- No migration: cloze notes use the existing `notes` table.

## Assumptions

- **`toImport` counts cards, not rows**: a file with 1 basic row and 2 cloze rows making 3 cards has `toImport` 4,
  matching `ImportResult.imported`. The panel shows the basic cards and the cloze notes separately.
- **Cloze duplicates compare passages, not card questions**: a cloze row is checked against the passages of cloze
  notes with a card in the target deck and earlier cloze rows, with the same case- and whitespace-insensitive
  comparison as questions. A basic row is still checked against card questions only.
- **The answer field is the extra** even when it is blank; a blank extra is allowed for cloze notes, so a cloze row
  with only a passage is valid.
- **Options are ignored for cloze rows**: a cloze row never becomes a multiple-choice card.
- **Media and sound removed from a cloze row count** under "had images removed", as for other rows.
- **The cloze-cards capability needs no delta**: creating a note through the import follows the existing "Creating
  cloze cards" rules except for the mode, which is specified in card-import-export.
