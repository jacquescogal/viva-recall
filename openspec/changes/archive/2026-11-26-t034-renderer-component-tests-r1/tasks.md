# Tasks

## 1. Conventions

- [x] 1.1 Add `settle()` in `src/renderer/src/testing/settle.ts` and use it in the ThemeControl, Author and Repair tests in place of `setTimeout(0)` (verify: those tests pass; no `setTimeout` left in `*.test.tsx`)
- [x] 1.2 Note the vitest 3 `projects` move next to `environmentMatchGlobs` in `vitest.config.ts` and in README (verify: both present)
- [x] 1.3 README: document `settle()`, fake timers with `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`, and throwing handler vs `ipcError` (verify: section present)
- [x] 1.4 Helper test: a throwing handler rejects with the thrown error (verify: `testing/api.test.tsx` passes)
- [x] 1.5 Align with the conventions: `stubApi` JSDoc says throw simulates a transport failure, and the Repair test settles before its no-request assertion (verify: `Repair.test.tsx` passes)
- [x] 1.6 Run `npm test` and `npm run typecheck` (verify: both pass)
