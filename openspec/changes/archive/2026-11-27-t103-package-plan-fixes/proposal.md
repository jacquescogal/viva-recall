# Proposal

## Why

A new human decision (R-040, final) removes cloze and reverse cards from the app, so the deck package import planner
must stop planning them. Review of the planner also found hostile fields that crash it (unbounded bold/italic
nesting) or freeze the main process (searches repeated from every opener), which an untrusted package must never do.

## What Changes

- Cloze note types' notes are skipped and counted, never planned.
- A standard note imports only its template-0 card, as one free card; template-1 (reverse) cards are skipped and
  counted; a note with only a template-1 card is skipped and counted; templates 2+ stay skipped and counted.
- Each skip reason comes with a user-facing message (saying cloze and reverse cards aren't supported, naming no other
  app), per plan and per note type.
- Field conversion caps bold/italic nesting and runs in linear time on any field; a field over 1 MB makes its note
  invalid. Conversion never throws.
- Duplicates are checked by the one card's question only; the cloze passage check goes.
- Minor fixes: mapping indexes must be whole numbers, skipped-card counts only cover imported notes, character
  references never decode to a lone surrogate, and image inspection re-checks cancellation before returning.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-package-import`: field mappings, card identity and plan summary are modified; standard notes by template,
  markup conversion and duplicates are replaced by free-card, conversion and duplicate requirements without their
  reverse/cloze scenarios; the cloze notes requirement is replaced by skipping cloze notes; hostile field input is
  added.

## Impact

- `src/main/import/package/plan.ts` (planner: free cards only; `planClozeNote` removed), `src/main/import/clean.ts`
  (`relaxGaps` removed; linear scans and nesting cap), `src/main/import/package/media.ts`, `src/shared/types.ts`
  (package plan types reshaped; nothing outside the planner uses them yet), tests.

## Assumptions

- The plan's planned items are now flat cards (`cards`), one per imported note, instead of notes holding cards.
- Images referenced only by cloze notes are not read during image inspection, since those notes are never imported.
- A conversion failure that should be impossible is caught and the note counted invalid, so a planner bug on hostile
  input can't stop the whole plan.
