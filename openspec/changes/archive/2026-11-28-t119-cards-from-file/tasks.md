# Tasks

## 1. Main side

- [x] 1.1 Add `src/shared/sources.ts` (result types, `sourceLimitsText`, `joinSections`) and the `sources:formats`, `sources:open`, `sources:cancel` channels; unit tests for the sentence before and after .pdf (`npm test`)
- [x] 1.2 Add `IpcHost.pickSourceFile` (desktop dialog filtered to `SOURCE_EXTENSIONS`) and the handlers with cancel and message-only errors; `ipc.test.ts` covers no path accepted, cancelled dialog, read, cancel during dialog and during read, refusal without cause, unexpected error

## 2. From notes UI

- [x] 2.1 Add `SourceSections.tsx` (checkboxes, Select all, running count, Use selected disabled over the limit) with `SourceSections.test.tsx`
- [x] 2.2 Wire From file…, the limits text, Cancel, inline errors, focus and announcements into `NotesDrafts.tsx`; component tests for the acceptance scenarios (pick 3 sections → use 2 → Generate enabled; over the limit; refused file leaves notes; cancel; focus)

## 3. e2e

- [x] 3.1 Stub `pickSourceFile` in `src/main/e2e/run.ts` (with `nextSourcePick`), wire it in `src/main/index.ts`, drop `readSlides` and its fixtures import, let `StubLlm` answer the draft-cards prompt; `e2e.test.ts` updated
- [x] 3.2 Extend the keyboard walkthrough in `e2e/run.mjs` with the from-file steps (refusals, pick, select, Use selected, Generate) and a screenshot; `npm run e2e` passes

## 4. Checks

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --specs --strict` and `openspec validate t119-cards-from-file --strict` pass
