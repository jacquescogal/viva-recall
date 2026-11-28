# Tasks

## 1. Data

- [x] 1.1 Migration 23: delete every card of a note and every row naming one, drop `notes`, `note_id`, `note_ord`, `buried_by_log` (rebuild); test from a migration-22 database (cloze card, reverse pair, two free cards, exam with a cloze card, appeals, history) with foreign-key and orphan checks, and the pre-migration backup holding the deleted cards
- [x] 1.2 Repo: remove note queries and columns, sibling burial helpers, `listClozePassages` and note fields in media references
- [x] 1.3 Destructive migrations: `destructive` flag, checked pre-migration backup or `SafetyBackupError` with nothing migrated; Retry/Quit message box at start-up; tests (backup fails, wrong card count, integrity, Retry, Quit, non-destructive unchanged)

## 2. Main services, IPC and shared code

- [x] 2.1 Cards, study and exam services: remove reverse/cloze creation, note editing and preview, note-based clarifying, `onePerNote`, sibling burying and its undo, one-card-per-note in exams
- [x] 2.2 Repair, appeals, generation and media: remove the now unreachable note and cloze branches (prompt text left to T-111)
- [x] 2.3 Remove the note/cloze IPC channels and types, `Card.note`, `src/shared/cloze.ts`, `src/shared/cardNotes.ts` and the cloze parts of `richText.ts`

## 3. Import, export and renderer

- [x] 3.1 Text import plan skips and counts cloze rows (question or answer markup), imports reversed-card rows front to back and counts their reverse cards; the import panel shows the counts as not supported; export test
- [x] 3.2 Renderer: remove the card page's unsupported-note branch, unexport `PreviewField`, update fixtures and tests; restore the MATHS_PLAIN comment in e2e

## 4. Checks

- [x] 4.1 npm test, typecheck, lint, e2e, `openspec validate --specs --strict` and validation of this change
