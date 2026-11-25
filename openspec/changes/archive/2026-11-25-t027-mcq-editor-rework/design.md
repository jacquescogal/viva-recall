# Design

## Context

`McqOptionsEditor` renders a `McqDraft` (`{ options, correct, nextId }`) with a radio per row; `mcqDraft.ts` holds the pure state functions and is unit-tested. Storage is `McqOptions { options, correct }`. T-026 added `mcq:generateOptions(McqGenerateRequest) → McqGeneratedOptions { answer, wrong }`, where `wrong` holds only new options. App settings are the `AppConfig` object stored in the `settings` table under `config`, edited in `SetupScreen`.

## Goals / Non-Goals

Goals: answer-on-top editor, configurable starting rows (2–4), Add/Remove within 2–4, Generate with busy and inline errors, existing cards opened with the correct option on top.

Non-goals: repair-chat handoff for unclear questions (T-029); Library changes (T-022); changing CSV import limits.

## Decisions

- **Draft shape**: `McqDraft = { options: McqOptionDraft[]; nextId }` where `options[0]` is always the answer. The `correct` field and `chooseCorrect` go away; `toInputs` marks the first non-blank-filtered row correct only when the answer row is filled. This keeps one list for focus/Enter handling (`enterInOption` unchanged in spirit) and makes "answer on top" structural rather than a flag.
- **Limits**: editor max rows = `MCQ_AUTHORING_MAX_OPTIONS` (4), min rows = `MCQ_MIN_OPTIONS` (2). `newDraft(rows)` clamps to 2–4. `draftFromMcq` moves the correct option to index 0 and keeps the rest in order; it does not truncate cards with more than 4 options.
- **Errors**: `draftErrors` runs `validateMcq` on `toInputs`. When the answer row is blank, the "Mark exactly one option as correct" error is replaced with "Write the answer"; otherwise validateMcq messages are used as they are (so "at least 2 options" covers a missing wrong option).
- **Generate**: `generateRequest(question, draft)` builds `{ question, answer|null, wrong: filled wrong texts, slots: empty rows }` or returns `null` when it can't run (blank question, no empty row, more than 4 rows). `applyGenerated(draft, result)` fills the blank answer row with `result.answer` and the blank wrong rows, in order, with `result.wrong`. The editor calls the IPC itself (it already knows its draft), so Author and CardDetail only pass the question. While busy, inputs and buttons are disabled; on error the draft is untouched and the message shows under the rows.
- **Change detection**: `draftChanged` compares the answer with the saved correct option and the filled wrong options with the saved non-correct options in order, so opening and re-saving a card in a different stored order counts as unchanged.
- **Setting**: `AppConfig.mcqDefaultOptions: number` with `DEFAULT_CONFIG` = 2; `ConfigStore.get` clamps stored values to 2–4 and falls back to 2 for older configs; `AppConfigSchema` uses `z.number().int().min(2).max(4).default(2)`. `App.tsx` passes it to `AuthorScreen`.
- **Length limit**: `MCQ_OPTION_MAX_CHARS = 2000` in `src/shared/mcq.ts`, used by the IPC schemas and by `checkReply` in `mcqOptions.ts` (an over-long generated answer or wrong option is a repairable error).

## Risks / Trade-offs

- Saving a card from card detail rewrites its stored option order (answer first). Study and exams shuffle options and record option text, so the learner-visible behaviour is unchanged.
- The old spec allowed up to 8 options in the editor; that limit now only applies to import and to existing cards.
