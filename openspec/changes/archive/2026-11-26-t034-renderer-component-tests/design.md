# Design

## Context

Tests run through `npm test`, which starts vitest inside Electron with `ELECTRON_RUN_AS_NODE=1` so `better-sqlite3` loads against Electron's ABI. `vitest.config.ts` includes only `src/**/*.test.ts` in the node environment with a proxy setup file. The renderer talks to main only through `window.api` (`invoke(channel, args)` and `on(event, cb)`), wrapped by `call()`/`on()` in `src/renderer/src/api.ts`, which rethrows `{ __ipcError }` values as `ApiError`. The renderer entry wraps `App` in `StrictMode` and no other providers.

## Goals / Non-Goals

**Goals:**
- `*.test.tsx` run in jsdom in the same `npm test` run; `*.test.ts` stay in node.
- A tiny, typed `window.api` stub that tests configure per channel.
- First tests for the four flagged wirings.

**Non-Goals:**
- Testing App routing or the main process from component tests.
- Adding jest-dom matchers, snapshot tests or coverage tooling.

## Decisions

- **`environmentMatchGlobs` over a workspace.** vitest 2.1 supports `environmentMatchGlobs: [['src/**/*.test.tsx', 'jsdom']]` in the single existing config, so `npm test` and filters like `npm test -- theme` keep working unchanged. A workspace would split the config in two for no gain at this size.
- **JSX via esbuild.** The config sets `esbuild: { jsx: 'automatic' }` so test files compile with the React 17+ runtime without adding the React plugin to vitest.
- **One setup file for both environments.** `src/renderer/src/testing/setup.ts` is added to `setupFiles` next to the proxy setup; it does nothing when there is no `window`. In jsdom it registers Testing Library's `cleanup`, removes the `window.api` stub after each test, clears `localStorage`, and installs a `matchMedia` stub (jsdom has none; ThemeControl needs it).
- **`stubApi(handlers)` helper.** `src/renderer/src/testing/api.ts` exports `stubApi({ 'channel': (...args) => result })`, typed against the IPC `Channel`/`Args`/`Returns` types. It installs `window.api`, records `{ channel, args }` in `calls`, offers `callsTo(channel)`, and returns an `IpcError` for unstubbed channels so a missing stub fails loudly in the UI rather than hanging. `ipcError(message, code)` builds main-process errors (used for the unclear-question decline).
- **Fixture builders.** `src/renderer/src/testing/fixtures.ts` builds a deck, a multiple-choice card, the unclear-question decline and a rework turn, so screen tests stay short. The helper itself has a small `testing/api.test.tsx` (DOM present, calls recorded, no stub left over between tests, errors rethrown, events delivered).
- **Real screens, stubbed bridge.** Author and CardDetail are mounted as-is; only the channels they call on load (`decks:list`, `decks:stats`, `cards:since`, `cards:get`, `checks:versions`) and the flagged flows (`mcq:generateOptions`, `repair:reworkQuestion`) are stubbed. The rework pane is opened the way a user opens it: Generate declines with the unclear code, then Fix with assistant.
- **Versions.** jsdom ^25, @testing-library/react ^16 with @testing-library/dom ^10, @testing-library/user-event ^14: all support React 18.3 and Node 20 (Electron 33), and vitest 2.1 accepts any jsdom.

## Risks / Trade-offs

- [Electron's Node runs jsdom] → jsdom 25 supports Node 18+; Electron 33 ships Node 20.
- [Screens' load-time calls change later] → unstubbed channels return an IpcError, so the test fails with a visible message rather than silently.
- [`environmentMatchGlobs` is deprecated in vitest 3] → noted in the README; moving to `projects` is a small config change when vitest is upgraded.
