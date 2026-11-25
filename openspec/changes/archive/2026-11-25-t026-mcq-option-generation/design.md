# Design

## Context

Check generation (`generateCheckSet` in `src/main/services/generation.ts`) already asks the generator agent for JSON, parses it with `extractJsonObject`, validates it and retries once with the validation errors. Option generation follows the same shape. The multiple-choice option rules live in `src/shared/mcq.ts` (2 to 8 options for cards and CSV import).

## Goals / Non-Goals

- Goals: a stateless main-process service and IPC channel whose contract the editor (T-027) can build on.
- Non-goals: editor UI, saving cards, the repair chat for unclear questions (T-029).

## Decisions

- **Reply format.** The model returns `{"answer": "...", "wrong": ["..."]}`, or `{"unclear": "<reason>"}` to decline. `answer` is requested only when the user gave none; when given, a returned `answer` is ignored. A JSON decline is used rather than free text so the service can tell a decline from garbage output (which is retried).
- **Contract types in `src/shared/types.ts`.** `McqGenerateRequest = { question, answer?: string | null, wrong: string[], slots }` and `McqGeneratedOptions = { answer: string, wrong: string[] }`. `wrong` in the result holds only new options.
- **Authoring limit.** `MCQ_AUTHORING_MAX_OPTIONS = 4` is added to `src/shared/mcq.ts` beside the import/card limit of 8, so the editor uses the same constant.
- **Errors.** `McqGenerationError` for bad requests and twice-invalid replies; `McqUnclearQuestionError` (a subclass) for declines, with a message starting "This question is too unclear to suggest options:". The IPC layer already returns `Error.message` to the renderer.
- **Validation ownership.** Request checks happen before any model call; reply checks reuse the case-insensitive, trimmed comparison used by `validateMcq`.
- **IPC schema.** `mcq:generateOptions` takes one request object: strings up to 2000 characters, `wrong` up to 4 items, `slots` an integer 1 to 4. The 4-option total is checked in the service so the message is readable.

## Risks / Trade-offs

- [Model keeps repeating an option] → one repair retry, then a readable failure; the user can retry or write the option.
- [Live test needs a chat model that TypeSafe does not provide] → the test reads generator settings from env and skips with a note when they are missing.
