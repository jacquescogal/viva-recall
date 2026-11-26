## Why

Every test so far runs in Node or jsdom, which have no layout, no colour and no real heights. Layout bugs
(a forecast panel that jumps in height between months, a progress track that collapses to zero, a page that
scrolls sideways) and theme bugs (unreadable text in Dark) slip through. An end-to-end run of the real,
built Electron app that takes screenshots in Light and Dark and measures a few real boxes closes that gap.

## What Changes

- Add `npm run e2e`: builds the app, launches it headless under `xvfb-run` with Playwright's Electron
  support, walks the main flows and writes Light and Dark screenshots to `e2e-artifacts/` (gitignored).
  It is not part of `npm test`.
- Add an e2e-only switch in the main process (`VIVA_RECALL_E2E=1`, honoured only in an unpackaged build):
  it points user data at a throwaway directory, seeds a fixed fixture (nested and archived decks,
  free-text and multiple-choice cards, review history, due dates spread over months), replaces the
  marker and the generator/appeal agents with deterministic local stubs, and refuses and records every
  outbound HTTP(S) request so the run can prove none was made.
- Add real-layout assertions: forecast panel height identical across three months and with/without a
  selected day; the study progress track has a non-zero size on the first card; no horizontal scroll at
  1280x800.
- Document how to run it and where the screenshots go in the README.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `code-linting`: the project's quality checks gain an opt-in end-to-end run with screenshots and layout
  assertions, and an e2e-only stub switch that is inert in normal runs. (The task is scoped to this
  capability; see Assumptions.)

## Impact

- New `e2e/` (runner, fixture), `src/main/e2e/` (stub switch, stubs, seeding), a small hook in
  `src/main/index.ts`.
- `package.json` gains an `e2e` script; no new dependency (the container's pre-installed Playwright is
  used via `require('playwright')`).
- `.gitignore` gains `e2e-artifacts/`; `eslint.config.mjs` lints `e2e/` with Node and browser globals.
- README gains an "End-to-end screenshots" section.

## Assumptions

- The task lists only the `code-linting` capability, so the new requirements are added there rather than
  in a new `e2e-testing` capability. They describe developer-facing checks, like the lint command.
- A fixed clock is not used: main and renderer each read the real clock, and faking both consistently is
  invasive. Instead the fixture seeds every date relative to the moment of the run, so screenshots differ
  only in the month/day labels.
- Playwright is not added to `package.json`: the runner loads the pre-installed `playwright` via
  `require('playwright')` (global `NODE_PATH`), because pinning a version could fail to find the
  container's browser build. Electron itself comes from `node_modules/electron`.
- Study history (T-042) has not landed on the base, so its screenshot is skipped when the lobby has no
  history section. Card text search (T-041) is captured through the Library search box as it exists on base.
- `eslint.config.mjs` is edited only to give `e2e/` the right globals, so `npm run lint` keeps passing.
