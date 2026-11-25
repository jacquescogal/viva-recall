# Proposal

## Why

Writing good wrong options for a multiple-choice card is the slow part of authoring one. The generator agent can suggest them: the user gives a question (and optionally the answer), and the agent fills the empty option slots, writing the answer too when it is missing. This change adds the generation service and its IPC channel. The editor that calls it comes next (T-027), and resolving unclear questions through the repair chat comes later (T-029).

## What Changes

- New prompt `src/main/prompts/mcqOptions.ts` with its own version constant. The generator returns a JSON object with the answer (only when it was not given) and the wrong options, or declines with a reason when the question is too unclear.
- New service `generateMcqOptions(llm, request)` in `src/main/services/mcqOptions.ts`. The request is the question, an optional answer, the wrong options already written, and the number of empty slots to fill. The result is `{ answer, wrong }`: the given or generated answer, and only the newly generated wrong options.
- Generated options are trimmed and checked: none blank, no repeats ignoring case, none equal to the answer or to an option already written, and exactly the number needed. An invalid reply gets one retry with the errors fed back, like check generation. Two invalid replies fail with a readable message.
- A decline fails with a readable "question is too unclear" message that includes the model's reason. It is not retried.
- Authoring allows at most 4 options in total: a request whose filled options plus slots exceed 4 is refused. CSV import keeps its limit of 8.
- New IPC channel `mcq:generateOptions` with a zod schema. The request and result types are exported from `src/shared/types.ts` for the editor.
- Nothing is saved: the result is a suggestion for the editor's draft.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `multiple-choice-cards`: adds suggesting multiple-choice options with the generator agent.

## Impact

- New `src/main/prompts/mcqOptions.ts`, `src/main/services/mcqOptions.ts` and their tests, plus an opt-in live test.
- `src/shared/types.ts` (request/result types), `src/shared/mcq.ts` (authoring limit of 4), `src/shared/ipc.ts` and `src/main/ipc.ts` (channel).
- No storage or migration changes; existing channels unchanged.

## Assumptions

- **Slots count the answer when it is missing.** `slots` is the number of empty option slots the user wants filled. Without an answer, one slot becomes the answer and the rest become wrong options, so question-only with 2 slots gives an answer and one wrong option. So the total after generation is the filled options plus `slots`, and it must be at most 4.
- **`wrong` in the result holds only the new options**, not the ones the user already wrote, so the editor can put them into its empty slots without reordering what is there.
- **Bad requests are refused before calling the model**: a blank question, no slots, more than 4 options in total, or existing options that are blank, repeated or equal to the answer. The message names the problem.
- **An answer returned by the model when one was given is ignored.** The user's answer always wins.
- **Live test credentials.** The task gates the live test on `TYPESAFE_API_KEY`, but TypeSafe's API serves only the Jev decision model, not a chat model. The live test therefore also needs a generator chat model, read from `GENERATOR_MODEL`, `GENERATOR_BASE_URL` (default the Gemini OpenAI-compatible endpoint), `GENERATOR_PROVIDER` (`openai_compat` or `anthropic`) and `GENERATOR_API_KEY`. Without `GENERATOR_MODEL` it is skipped with a note.
