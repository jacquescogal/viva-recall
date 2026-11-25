# Proposal

## Why

The multiple-choice editor still asks the user to write every option and pick the correct one with a radio, and starts with a fixed three slots. Option generation (T-026) now exists in main but is not reachable from the editor. Users want to write a question (with or without its answer), press Generate to fill the rest, and start from a number of rows they choose.

## What Changes

- The option editor's top row is always the **Answer** (labelled, no radio); the rows below are wrong options. Order does not matter to study because options are shuffled there.
- A new setting **Default multiple-choice options** (2–4, default 2) sets how many rows (Answer included) a new multiple-choice draft starts with. It lives in the app config and is edited on the Settings screen.
- **Add option** adds rows up to 4 in total; wrong rows can be removed down to 2 rows in total. The editor no longer offers up to 8 options (CSV import still allows 8).
- A **Generate** button asks the generator agent (`mcq:generateOptions`) to fill the empty rows, including the Answer row when it is blank. It shows a busy state; errors (including "too unclear") show inline and leave the draft unchanged.
- Submit/Save needs the answer plus at least one filled wrong option, and still goes through the existing option rules (`validateMcq`).
- Card detail opens an existing card with its correct option in the Answer row; saving stores the options answer-first with the correct index recomputed (storage shape unchanged).
- Option generation in main also refuses generated options longer than 2000 characters (the createMcq limit), so the repair retry catches over-long suggestions.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `multiple-choice-cards`: the Write cards editor, submit blocking, keyboard flow and card-detail editing change to the answer-on-top layout with configurable rows and Generate; generated options get a length limit; new requirement for the default-rows setting and for generating from the editor.

## Impact

- Renderer: `src/renderer/src/mcqDraft.ts` (+ tests), `components/McqOptionsEditor.tsx`, `screens/Author.tsx`, `screens/CardDetail.tsx` (MCQ edit panel only), `screens/Setup.tsx` (one field), `App.tsx` (pass the setting to Write cards), `styles.css` (answer-row label).
- Shared: `AppConfig.mcqDefaultOptions` in `src/shared/types.ts` and `AppConfigSchema` in `src/shared/ipc.ts`; `MCQ_OPTION_MAX_CHARS` in `src/shared/mcq.ts`.
- Main: `src/main/config.ts` default and clamping; `src/main/services/mcqOptions.ts` length check.
- No database migration (stored in the existing `config` setting), no new IPC channel.

## Assumptions

- The setting is part of `AppConfig` (saved through `config:save`) rather than a separate IPC channel; it shows on the Settings screen and in the setup wizard's agents step, next to "Concurrent generations".
- The default-rows setting applies to new drafts on Write cards (and to resetting after submit); card detail shows a card's existing options as they are (an imported card with more than 4 options shows all of them; Add option is disabled and Generate is unavailable for it).
- On save, options are stored answer-first (`correct = 0`); the previous order of the wrong options is kept. Since study shuffles options, this does not change what the learner sees.
- Generate is disabled while the question is blank or no row is empty; inputs are disabled while it runs, so the result fills exactly the rows that were empty.
- Removing rows only applies to wrong-option rows; the Answer row is always present.
