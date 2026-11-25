# Proposal

## Why

Multiple-choice cards (R-002) can be written and studied, but CSV export only writes `deck,question,answer`, so their options are lost, and import can only create free-text cards. Users moving decks between machines or editing them in a spreadsheet need multiple-choice cards to survive a CSV round trip.

## What Changes

- CSV export gains a fourth `options` column. For a multiple-choice card it holds the options in order, one per line inside the quoted cell, and the `answer` column holds the correct option's text. Free-text cards leave `options` empty.
- The import column mapping gains an optional **Options** column, guessed from an `options` header and changeable in the import panel.
- A row with a non-blank options cell becomes a multiple-choice card: saved `ready` and due now, never queued for generation, whichever import mode is chosen. The row is invalid (counted and listed with its line number) when its answer does not exactly match one option or its options break the multiple-choice option rules.
- Files without an options column import exactly as before.

## Capabilities

### New Capabilities
<!-- None. -->

### Modified Capabilities
- `card-import-export`: column mapping gains an optional options column; invalid-row rule covers multiple-choice rows; import modes leave multiple-choice rows ready; CSV export writes the options column; new requirement for multiple-choice rows on import.

## Impact

- `src/main/import/csv.ts` (options column), `src/main/import/plan.ts` (options mapping, MCQ row validation).
- `src/main/services/cards.ts` (import creates MCQ cards; export writes options).
- `src/shared/types.ts` (`ImportMapping.options`, `ImportCard.options`), `src/shared/ipc.ts` (zod schema accepts the options column, otherwise it would be stripped).
- `src/renderer/src/screens/ImportPanel.tsx` (Options column select, options in the sample, invalid-row hint).
- Tests: `csv.test.ts`, `plan.test.ts`, `cardImport.test.ts`, `ipc.test.ts`.

## Assumptions

- The options column is recognised by a header named `options` (case-insensitive). Anki exports and headerless files get no options column unless the user picks one.
- Options are split on line breaks (LF or CRLF); blank lines are ignored, like empty option slots in the editor. Each option is trimmed and HTML-cleaned like other fields.
- "Exactly matches" means the cleaned answer equals one cleaned option, case-sensitively. A case-only difference makes the row invalid.
- Invalid multiple-choice rows are counted under the existing `invalid` reason; no new skip reason is added.
- An option containing a line break cannot be represented in the newline-separated cell and would split on re-import; options are expected to be single-line.
- Multiple-choice rows are not counted in the short-answer warning, which is about auto-marking.
- In Generate mode, only free-text rows are queued; in Manual mode, free-text rows are manual-marked as before. Multiple-choice rows are the same in both modes.
- `src/shared/ipc.ts` and `src/shared/types.ts` are touched beyond the task's listed paths: without the zod schema change the options column chosen in the panel would be stripped before reaching main.
