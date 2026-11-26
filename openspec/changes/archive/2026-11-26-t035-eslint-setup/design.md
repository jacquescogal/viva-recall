# Design

## Context

No linter exists. The code base is an Electron app: `src/main` and `src/preload` (Node), `src/renderer`
(React 18.3, browser, plus `public/theme-init.js`, a classic browser script), `src/shared`, and vitest tests
(`*.test.ts` in Node, `*.test.tsx` in jsdom). TypeScript is pinned to 5.6. Several files already carry
`eslint-disable` comments for `react-hooks/exhaustive-deps`.

## Goals / Non-Goals

**Goals:** a fast, non-type-aware lint that exits 0 today and catches hook-order bugs.

**Non-Goals:** type-aware rules, formatting (Prettier), React Compiler rules, removing existing `any`s.

## Decisions

- **Flat config in `eslint.config.mjs`** using `tseslint.config(...)`: ESLint 9's default format; `.mjs`
  because `package.json` has no `"type": "module"`.
- **Versions:** `eslint` 9.39, `@eslint/js` 9.39, `typescript-eslint` 8.x (supports TS >=4.8 <6.1),
  `eslint-plugin-react-hooks` 7.x (flat-config native), `globals` 17. ESLint 10 was not chosen because the
  task asks for ESLint 9.
- **Hooks rules set explicitly** rather than `reactHooks.configs.recommended`: v7's preset adds React
  Compiler rules (`set-state-in-effect`, `refs`, ...) that would flag established patterns; the task asks for
  exactly two rules.
- **Globals per area:** browser for `src/renderer/**`, Node for main/preload/scripts/config files, Node +
  browser for tests (they run in Node or jsdom). `no-undef` is already disabled for TS files by
  typescript-eslint, so globals mostly matter for JS files.
- **Turned-down rules** (each commented in config): `no-explicit-any` -> warn; `no-unused-vars` relaxed to
  ignore `_`-prefixed names and rest siblings.
- **Regression test** `src/main/lint.test.ts` (Node environment) uses `new ESLint({ cwd })` and
  `lintText` with a `.tsx` filePath under `src/renderer` so the project config applies.

## Risks / Trade-offs

- [ESLint's Node API inside the Electron-as-Node test runner] -> it is pure JS; the test only lints a string.
- [`no-explicit-any` as warn leaves noise] -> visible but non-failing; can be ratcheted up later.
