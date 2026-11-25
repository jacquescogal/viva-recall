## 1. Contract

- [x] 1.1 Add `McqGenerateRequest` / `McqGeneratedOptions` to `src/shared/types.ts` and `MCQ_AUTHORING_MAX_OPTIONS` to `src/shared/mcq.ts` (verify: `npm run typecheck`)
- [x] 1.2 Add the `mcq:generateOptions` zod schema in `src/shared/ipc.ts` with tests in `src/shared/ipc.test.ts` (verify: `npm test -- ipc`)

## 2. Prompt and service

- [x] 2.1 Add `src/main/prompts/mcqOptions.ts` with `MCQ_OPTIONS_PROMPT_VERSION`, system prompt, user and repair messages; cover it in `src/main/prompts/prompts.test.ts` (verify: `npm test -- prompts`)
- [x] 2.2 Add `generateMcqOptions` in `src/main/services/mcqOptions.ts` with request checks, reply validation, one repair retry and the unclear-question error (verify: `npm test -- mcqOptions`)
- [x] 2.3 Unit tests with a scripted fake `LlmClient` for every scenario in the delta spec (verify: `npm test -- mcqOptions`)

## 3. Wiring and live check

- [x] 3.1 Register `mcq:generateOptions` in `src/main/ipc.ts` using `ctx.llm('generator')`, with nothing saved (verify: `npm run typecheck`)
- [x] 3.2 Add the opt-in live test `src/main/services/mcqOptions.live.test.ts` and run it with `TYPESAFE_API_KEY=dummy npm test -- mcqOptions.live` (verify: test passes or skips with a note; here it skips because no generator chat model is configured)
- [x] 3.3 Run `npm test`, `npm run typecheck` and `openspec validate --all --strict`
