# Console Study

A local Electron app for open-ended flashcards. You write the question and the answer. An LLM turns your answer into small yes/no checks. A decision model marks each review: Jev through the TypeSafe API, or Laya running on your own machine. FSRS schedules the cards. When you dispute a mark, an appeal agent talks it through with you and can fix the checks, but only if the card's regression bank still passes.

## Run

```bash
npm install          # also rebuilds better-sqlite3 for Electron
npm run dev          # development
npm test             # unit tests (run under Electron's Node)
npm run typecheck
npm run dist:mac     # unpacked macOS build in dist/
```

To mark with Laya, start it yourself before you run the setup wizard:

```bash
pip install "laya[serve]"
laya-serve           # http://localhost:8000 by default
```

## Layout

```
src/shared/      check-set schema (zod), domain types, IPC channel schemas
src/main/        Electron main process: every network call, all keys, SQLite
  domain/        decide() verdict logic, FSRS scheduler with replay, marker wording
  marker/        Jev and Laya clients (POST /v1/systemone, Noul questions)
  llm/           OpenAI-compatible and Anthropic chat clients
  prompts/       generator and appeal-agent prompts (versioned)
  services/      generation queue, marking/regression, calibration, cards, study, appeals
  db/            migrations and repository
src/preload/     contextBridge allow-list
src/renderer/    React UI
resources/fixtures/fixtures.json   calibration fixture suite
openspec/        proposal, specs, design and tasks for this build
docs/diagrams/   schema and flow diagrams
```

Data is stored in `<userData>/study.db`. API keys are encrypted with Electron `safeStorage` and never sent to the renderer.
