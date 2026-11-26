# Tasks

## 1. Harness

- [x] 1.1 Add jsdom, @testing-library/react, @testing-library/dom and @testing-library/user-event as dev dependencies (verify: `npm ci` succeeds, `npm run licenses:check` passes)
- [x] 1.2 Run `*.test.tsx` in jsdom and keep `*.test.ts` in node in `vitest.config.ts`, with a DOM setup file (verify: `npm test` runs both kinds and passes)
- [x] 1.3 Add the `window.api` stub helper in `src/renderer/src/testing/` (verify: used by every component test below; typecheck clean)

## 2. First component tests

- [x] 2.1 ThemeControl: one `appearance:setTheme` on mount under StrictMode and one per pick (verify: `ThemeControl.test.tsx` passes)
- [x] 2.2 QuestionReworkChat: full transcript shows the too-long notice, keeps the text, sends nothing (verify: `Repair.test.tsx` passes)
- [x] 2.3 Author: card-type switch closes the rework pane and switching back requests no new turn (verify: `Author.test.tsx` passes)
- [x] 2.4 CardDetail: editing the question closes the rework pane (verify: `CardDetail.test.tsx` passes)

## 3. Docs and checks

- [x] 3.1 Document writing a component test and stubbing `window.api` in README (verify: section present)
- [x] 3.2 Run `npm test`, `npm run typecheck` and `npm run licenses:check` (verify: all pass)
