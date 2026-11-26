## Context

Option suggestion (`mcq:generateOptions`, `src/main/services/mcqOptions.ts`) already calls the generator agent with a JSON reply, validates it and does one repair retry. The question rework prompt escapes tag-like text with `escapeTagged` in `src/main/prompts/repair.ts`. Cards are created through `cards:create` (enqueues check generation) and `cards:createMcq` (validated with `validateMcq`). The default option count lives in `AppConfig.mcqDefaultOptions`.

## Goals / Non-Goals

**Goals:** draft cards from pasted notes, reviewed before saving; Free text, Multiple choice or Mix; reuse the existing generator client, validation-and-repair pattern and create paths.

**Non-Goals:** storing drafts across restarts; aborting the HTTP request on Cancel; adding or removing option rows in a draft; choosing how many drafts to ask for.

## Decisions

- **One IPC channel** `notes:generateCards` taking `{ notes, kind }` (kind `free | mcq | mix`) and returning `{ drafts, capped }`. The IPC schema allows a generous string length so the main process can give the readable 20,000-character message itself (as option generation does for its rules). The option count is read from config in main, so the renderer cannot ask for more than the setting.
- **Service** `generateCardsFromNotes(llm, request, optionCount)` in `src/main/services/notesCards.ts`: checks the request, sends one user message, parses with `extractJsonObject` and a zod schema (`{ cards: [{ type: 'free', question, answer } | { type: 'mcq', question, answer, wrong }] }`), then rule checks (blank, length, wrong count, duplicates, kinds for the chosen type). Failures feed back once via a repair message; then `NotesGenerationError` (a `GenerationError`) with a readable message. More than 20 drafts are cut to 20 with `capped: true`. An empty list is an error.
- **Prompt** in `src/main/prompts/notesCards.ts`: system prompt about grounding, card quality and the output shape; user message wraps notes in `<notes>…</notes>`, escaped with a generalised `escapeTags(value, names)` added to `repair.ts` (`escapeTagged` becomes a wrapper so its behaviour is unchanged).
- **Renderer**: `NotesDrafts` component (`src/renderer/src/components/NotesDrafts.tsx`) owns notes, type, the generate request and the draft list. Author.tsx adds a "Write / From notes" switch; the From notes view has its own deck picker sharing Author's `deckId`. Keep calls `cards:create` or `cards:createMcq` (answer first, `correct: true`) and then the parent's `onSaved` reloads the session list. Validation of drafts reuses `validateMcq` for multiple choice.
- **Cancel** uses a request counter: replies for an older counter are ignored.

## Risks / Trade-offs

- A cancelled request still runs to completion in main and uses generator tokens. Acceptable: cancel is rare and the alternative needs an abort path through the LLM client.
- Long notes produce long prompts; the 20,000-character cap keeps them within normal model context.
