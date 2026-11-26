## 1. Main-process e2e switch

- [x] 1.1 Add `src/main/e2e/switch.ts` (flag read, inert without flag or when packaged) and `run.ts` (user-data path, network guard, probe)
- [x] 1.2 Add stub marker and stub LLM (`src/main/e2e/stubs.ts`) and an optional `stubs` option on `AppContext`
- [x] 1.3 Add fixture seeding (`src/main/e2e/seed.ts`) and hook switch, stubs and seeding into `src/main/index.ts`
- [x] 1.4 Unit tests: switch inert, stubs, fetch guard, seeding and marking of the e2e answers

## 2. Runner and fixture

- [x] 2.1 Add `e2e/fixture.json` (nested, inactive, archived decks; free-text and MCQ cards; history; due dates over months)
- [x] 2.2 Add `e2e/run.mjs`: launch under xvfb, flows, Light/Dark screenshots, layout and no-request assertions
- [x] 2.3 Add `npm run e2e`, gitignore `e2e-artifacts/`, lint `e2e/` with Node and browser globals

## 3. Docs and checks

- [x] 3.1 Document the e2e run in the README
- [x] 3.2 Shoot the deck-panel card search (T-041) with a highlight-clipping check, and the Study history (T-042) scrolled into view with an in-window and differs-from-lobby check
- [x] 3.3 Run `npm run e2e`, `npm test`, typecheck and lint; review the screenshots
