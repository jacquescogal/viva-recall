# Tasks

## 1. Prompts

- [x] 1.1 Generator: remove `CLOZE_CARD_NOTE`, `CLOZE_QUALITY_RULE` and the `noteKind` option; bump the version
- [x] 1.2 Repair: remove the `note` input, `RepairNote`, the note line and `CLOZE_REPAIR_RULES`; bump the version
- [x] 1.3 `withImages`/`ImageSources`: remove the passage field

## 2. Services and types

- [x] 2.1 `generateCheckSet`: drop the note kind option
- [x] 2.2 Repair options: remove `new_passage` from the schema and `RepairOption`; remove `NoteKind` and `NoteFields`

## 3. Tests and specs

- [x] 3.1 Prompts test: every exported prompt builder has no "cloze", "gap" or "reverse card"; versions bumped; remove the cloze tests
- [x] 3.2 Update repair, renderer Repair and version tests for the removed passage field and new versions
- [x] 3.3 Rename the two stale marking-checks scenario headers in the main spec; run all checks
