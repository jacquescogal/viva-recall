# Proposal

## Why

Review of t034-renderer-component-tests found conventions future component tests will copy that were missing or misdescribed: negative assertions waited with ad hoc `setTimeout(0)`, the README did not say how fake timers, thrown stub errors or the vitest 3 config change work, and the archived design described the stub as typed against return types when it deliberately is not.

## What Changes

- Add a shared `settle()` helper in `src/renderer/src/testing/` and use it for negative assertions in the ThemeControl, Author and Repair tests.
- README: document `settle()`, that fake-timer tests must use `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`, that a throwing stub handler simulates an IPC transport failure while `ipcError` simulates a main-process error, and that `environmentMatchGlobs` moves to `projects` on vitest 3.
- `vitest.config.ts`: one-line note next to `environmentMatchGlobs` about the vitest 3 move.
- A helper test showing a throwing handler reaches the caller as thrown, not as `ApiError`.
- Correct the design record (see design.md here); the archived change is left untouched.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `card-repair`: adds "Renderer component test conventions" (settling before negative assertions, thrown handlers versus main-process errors, and their documentation, including fake timers with user-event and the vitest 3 config move).

## Impact

`README.md`, `vitest.config.ts`, `src/renderer/src/testing/settle.ts`, `src/renderer/src/testing/api.test.tsx`, `ThemeControl.test.tsx`, `Author.test.tsx`. No production code changes.

## Assumptions

- The archived change folder is not edited; its design corrections are recorded in this follow-up's design.md instead.
