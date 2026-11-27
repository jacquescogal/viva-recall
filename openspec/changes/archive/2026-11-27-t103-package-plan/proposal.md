# Proposal

## Why

A deck package (.apkg) can now be read safely into typed contents (T-101), but nothing turns those contents into
cards yet. The import preview and the import itself (T-104) need one plan, built without touching the database, that
says which notes become which cards, in which decks, with which tags, images and suspension, and what is skipped and
why, the same way the CSV/text import planner does for files.

## What Changes

- A package import planner: package contents plus what the database already holds become a plan of notes and cards,
  with per-note-type field mappings (defaults the user can change in the preview), counts, per-note-type summaries,
  samples and skipped reasons.
- Standard note types: first field the question, second the answer; a note with cards at the first and second
  template becomes a reverse note, one with only the first template a standalone free card; further templates are
  skipped and counted.
- Cloze note types: the `Text` field (or the first) is the passage, `Extra` / `Back Extra` (or nothing) the extra;
  each package card's ordinal + 1 is its gap number. Cloze notes are planned the way cloze notes are stored now
  (one card per gap number), kept in one place so the planned one-card-per-passage change can replace it.
- Field markup conversion: package HTML becomes the app's formatting source (bold, italic, line breaks, lists,
  maths, images), never passing HTML through; sounds are dropped and counted; literal text is escaped so it stays
  literal. A shared `escapeText` helper does the escaping; inside cloze gaps, escapes are dropped where the gap reads the same
  without them, so cloze answers stay plain text.
- Images referenced by notes are checked (size limit, allowed type by content) and hashed before planning; skipped
  ones are counted by reason.
- Decks follow the package's deck path as nested decks, tags follow the tag rules (invalid ones dropped and
  counted), suspended cards stay suspended, and duplicates of existing questions or cloze passages are skipped.
- Each planned card keeps the package note's identifier, its card ordinal and its review log entries, so the import
  can bring review history.
- More than 50,000 cards to import is refused with a readable error.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-package-import`: adds requirements for planning a package import (mappings, note kinds, cloze, markup
  conversion, decks/tags/suspension, duplicates, images, card limit, review identity, plan summary).

## Impact

- New `src/main/import/package/plan.ts` (+ tests) and `src/main/import/package/media.ts` (image inspection).
- `src/main/import/clean.ts`: new `htmlToSource` and `imageSources` (existing `cleanField` unchanged).
- `src/main/import/plan.ts`: the deck resolution inside `buildPlan` is extracted into a reusable resolver, with no
  behaviour change, so both planners resolve decks identically.
- `src/shared/richText.ts`: new exported `escapeText` (additive).
- `src/shared/types.ts`: new package-import plan types (additive).
- `src/shared/media.ts`: `sniffImage` moves here from `src/main/services/media.ts`, which re-exports it unchanged.
- No UI, IPC or database change: the preview screen and the import commit are later tasks (T-104).

## Assumptions

- The cloze instruction in the task brief (plan cloze notes as the current model stores them, one card per gap
  number) is followed rather than the description's later one-card-per-passage note, which belongs to R-039/T-106.
  The cloze planning lives in one function so T-106 can switch it.
- A standard note with only a second-template card becomes a free card asking the second field and answering the
  first, matching the reverse note's second card.
- A note's deck is the home deck of its lowest-ordinal kept card; a card in a filtered deck counts in its home deck.
- A reverse note is a duplicate when either of its card questions already exists in the target deck.
- Images are checked and hashed before planning (an asynchronous step reading only the images notes reference), so
  planned text holds real `media:<hash>` references that the shared parser reads as images, instead of placeholders.
- Formatting that the shared parser would not read back exactly (for example bold inside a word) is dropped for that
  field rather than leaving stray markers; the text itself is kept.
