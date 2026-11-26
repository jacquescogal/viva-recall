## Context

All existing tests run in Node or jsdom. The app is Electron + React with main-process services wired in
`AppContext`; the marker (Jev/Laya) and the agents are built lazily from config. The container has a
pre-installed Playwright (with `_electron`) and `xvfb-run`.

## Goals / Non-Goals

**Goals:** run the built app for real, screenshot the main screens in Light and Dark, assert a few
real-layout properties, never touch a real API, and leave normal runs untouched.

**Non-Goals:** pixel-diffing against baselines, a fixed clock, running e2e in `npm test` or CI.

## Decisions

- **Switch:** `VIVA_RECALL_E2E=1` plus absolute `VIVA_RECALL_E2E_USER_DATA` and `VIVA_RECALL_E2E_FIXTURE`,
  read by `readE2eSwitch(env, app.isPackaged)` before `ready`. Packaged builds and runs without the flag
  get `null`, and `index.ts` does nothing further. With the flag but missing paths it throws, so a broken
  runner can never fall back to the real user data.
- **Stubs:** `AppContext` takes an optional `stubs: { marker, llm }`; `marker()` and `llm()` return them
  when set. The stub marker reports itself as Jev (fixed thresholds, no calibration) and answers each card
  check by word overlap between answer and check instructions, ignoring question words: deterministic,
  and realistic enough to give correct and misconception verdicts. The stub LLM always throws.
- **Network guard:** main-process `fetch` is replaced with one that records and throws; the default
  session's `webRequest` cancels and records every http/https/ws/wss request. The runner reads the log
  through `electronApp.evaluate` on `globalThis.__vivaRecallE2e` and fails if it is non-empty.
- **Fixture:** `e2e/fixture.json` in a compact form (key-point instructions and test answers, built into
  validated check sets). Seeding replays reviews at past dates through the scheduler, then pins each due
  date relative to now. The bundled Solar System template is seeded and spread over the next ~3 months.
  Three cards are due now in a known order (free text, free text, multiple choice) so the flow can get a
  correct verdict, a misconception (which brings the Retry), and a choice.
- **Runner:** `e2e/run.mjs`, plain ESM, loading `playwright` with `createRequire` (global `NODE_PATH`) and
  Electron from `node_modules`. One launch per theme on a fresh user-data directory, because a study
  session consumes the due cards. The window's content size is set to 1280x800 from the main process.
  `--no-sandbox` is passed only by the runner. The Playwright library API records no traces.

## Risks / Trade-offs

- No fixed clock → screenshots differ in dates by day; seeding relative to now keeps their content stable.
- Using the machine's Playwright means the README must say how to get it; acceptable to avoid a second
  browser download and a version that can't find the installed browser.
