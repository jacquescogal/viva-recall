# Proposal

## Why

The renderer has no component tests, so screen wiring (what a screen sends over the preload bridge, and when panes open and close) has only been typechecked for three sprints. Reviews kept flagging wiring bugs that pure-function tests could not catch: a theme sent twice under StrictMode, a too-long rework chat still sending, and the rework pane surviving a card-type switch or a question edit.

## What Changes

- Add a renderer component test harness: `*.test.tsx` files under `src/` run in a DOM environment (jsdom) with React Testing Library, while the existing `*.test.ts` suites keep running in node, all under `npm test` (the Electron-as-node runner).
- Add a small per-test helper that stubs `window.api` (the preload bridge) with a channel-to-handler map, records every call, and is removed after each test.
- Add the first component tests for wiring reviews flagged:
  - ThemeControl sends `appearance:setTheme` once on mount under StrictMode and once per pick.
  - QuestionReworkChat with a full transcript shows the too-long notice, keeps the typed text and makes no request.
  - Write cards (Author) closes the rework pane on a card-type switch and keeps it closed on switching back, with no new chat turn.
  - Card detail closes the rework pane when the question is edited.
- Document how to write a renderer component test and stub `window.api` in the README.
- New dev dependencies: jsdom, @testing-library/react, @testing-library/dom, @testing-library/user-event. THIRD_PARTY_NOTICES.md is regenerated only if `npm run licenses:check` requires it (dev dependencies are not shipped).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `appearance`: adds a requirement that the theme mirror's send-once-per-load and send-per-pick wiring is covered by a renderer component test.
- `card-repair`: adds requirements for the renderer component test harness (DOM environment, `window.api` stub, docs) and for component tests covering the question rework chat's too-long notice and the rework pane closing on Write cards and card detail.

## Impact

- `package.json`, `package-lock.json`: new dev dependencies.
- `vitest.config.ts`: includes `src/**/*.test.tsx`, runs them in jsdom, keeps `*.test.ts` in node.
- `tsconfig.web.json`: unchanged include already covers `src/renderer/src/**/*`; test files are typechecked by `npm run typecheck`.
- New `src/renderer/src/testing/` (window.api stub, DOM setup) and four `*.test.tsx` files next to their components/screens.
- `README.md`: a "Renderer component tests" section.
- No production code or runtime behaviour changes.

## Assumptions

- The task's capabilities are `appearance` and `card-repair`, and there is no developer-tooling capability, so the harness and docs requirement is placed in `card-repair`, whose rework chat and pane are the main subjects of the first tests. The pane-closing behaviour itself is specified in `multiple-choice-cards` ("Question rework pane follows its draft"); this change only adds test coverage for it and does not modify that requirement.
- Requirements about test coverage follow the project's precedent (`deck-templates` "Live alignment check against Jev").
- `@testing-library/jest-dom` is not added: plain Testing Library queries and vitest assertions are enough, and it keeps the dependency and typing surface small.
- Screens are mounted with no extra providers: the renderer entry wraps `App` only in `StrictMode`, and data comes through `window.api`, which the stub serves.
