# Tasks

## 1. Tooling

- [x] 1.1 Add eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks and globals as dev dependencies; verify `npm ls eslint` resolves 9.x
- [x] 1.2 Add `eslint.config.mjs` (presets, hooks rules, ignores, per-area globals, commented turned-down rules) and an `npm run lint` script; verify `npx eslint --print-config src/renderer/src/App.tsx` shows the hooks rules

## 2. Make lint pass

- [x] 2.1 Fix small lint errors in `src/` without behaviour change and add reasoned `eslint-disable-next-line` for intentional hook dependency lists (ThemeControl, Study); verify `npm run lint` exits 0
- [x] 2.2 Add a vitest test that lints a conditional-hook fixture through ESLint's Node API and asserts a `react-hooks/rules-of-hooks` error; verify it passes under `npm test`

## 3. Docs and checks

- [x] 3.1 Mention `npm run lint` in README dev commands; run `npm run licenses:check` and regenerate THIRD_PARTY_NOTICES.md if needed
- [x] 3.2 Verify `npm test`, `npm run typecheck` and `npm run lint` all pass
