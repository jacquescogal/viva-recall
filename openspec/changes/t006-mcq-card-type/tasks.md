# Tasks

## 1. Data model

- [x] 1.1 Add migration 6 (`cards.kind`, `cards.options_json`); verify with a test that upgrades a pre-6 database holding a free card and finds kind `free`, no options, unchanged status
- [x] 1.2 Add `CardKind`, `McqOptions`, `McqOptionInput` types and `kind`/`mcq` on `Card`; map them in `Repo.card()`; add repo insert/update for MCQ cards; verify with `npm run typecheck`

## 2. Validation

- [x] 2.1 Add `validateMcq` in `src/shared/mcq.ts` (2-8 options, non-blank, unique case-insensitively, exactly one correct, non-blank question); verify with unit tests for each rule

## 3. Service and IPC

- [x] 3.1 Add `CardService.createMcq` (ready, scheduled due now, no generation job, nothing saved on failure); verify with service tests
- [x] 3.2 Add `CardService.editMcq` (keeps schedule, no job) and guard `editText`/`regenerate` against MCQ cards; verify with service tests
- [x] 3.3 Add `cards:createMcq` and `cards:editMcq` channels and handlers; verify with a channel schema test and `npm run typecheck`
- [x] 3.4 Make `setManual` a no-op on status/queue for MCQ cards and leave MCQ cards out of `dueCards` (study due and study-ahead) until T-008; verify with service tests asserting no job and a free-only study queue
- [x] 3.5 Run `npm test` and `npm run typecheck`; both pass
