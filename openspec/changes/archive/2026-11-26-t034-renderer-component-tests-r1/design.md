# Design

## Context

Follow-up to the archived t034-renderer-component-tests. Two statements in its design.md were inaccurate; they are corrected here rather than by editing the archive.

## Decisions

- **Correction: stub typing.** `stubApi` handlers (`ChannelStub<C>`) are typed by channel name and argument tuple (`Channel`, `Args<C>`) only. Their return type is deliberately `unknown`, not `Returns<C>`, so fixtures can be partial and give only the fields a component reads. A typo in a channel name or wrong arguments still fails typecheck.
- **Correction: vitest 3 note.** The archived design said the README noted the `environmentMatchGlobs` deprecation; it did not. It is now noted in both `vitest.config.ts` and the README: move to `projects` (one node, one jsdom) on upgrading to vitest 3.
- **`settle()`.** `await act(async () => {})` flushes effects and microtasks, then one real macrotask inside `act` lets a stray effect's IPC request land before a negative assertion. It waits on a real timer, so fake-timer tests advance timers themselves and create their user with `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`.
- **Error simulation.** `ipcError(...)` is a main-process error: `invoke` resolves with an `IpcError` and `call()` rethrows it as `ApiError` with its code. A throwing handler makes `invoke` reject, as a broken IPC transport would, and the component sees the thrown error as is.

## Risks / Trade-offs

- [One macrotask may not be enough for multi-step async chains] → `settle()` is for "nothing more happens" checks; positive expectations still use `findBy*`/`waitFor`.
