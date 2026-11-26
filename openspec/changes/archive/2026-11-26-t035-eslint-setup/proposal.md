# Proposal

## Why

ESLint is not installed and the repo has no lint config, so `npm run lint` cannot run and hook-ordering
mistakes in renderer components (a conditionally called hook) are only caught at runtime. R-016 asks for a
working lint step with TypeScript and React hooks rules.

## What Changes

- Add ESLint 9 with a flat config (`eslint.config.mjs`): `@eslint/js` recommended, `typescript-eslint`
  recommended (not type-aware), and `eslint-plugin-react-hooks` with `rules-of-hooks` as an error and
  `exhaustive-deps` as a warning.
- Ignore build output and tool state: `out/`, `dist/`, `node_modules/`, `.foreman/`, `coverage/`.
- Lint renderer component tests (`*.test.tsx`) and other tests with test-appropriate globals.
- Add an `npm run lint` script and mention it in the README's development commands.
- Make `npm run lint` exit 0: fix small, behaviour-preserving lint errors in `src/`; turn noisy preset rules
  down (warn/off, or relaxed options) with a one-line comment in the config; mark intentional
  mount-only / version-token hook dependency lists with `eslint-disable-next-line` plus a reason.
- Add a vitest test that runs ESLint's Node API on a fixture with a conditional hook and asserts a
  `react-hooks/rules-of-hooks` error.
- Regenerate `THIRD_PARTY_NOTICES.md` if `npm run licenses:check` requires it (dev dependencies only).

## Capabilities

### New Capabilities
- `code-linting`: the project's static lint check: how it is run, what it covers, and the rules it enforces.

### Modified Capabilities

## Impact

- New dev dependencies: `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals`.
- `package.json` scripts, `README.md`, new `eslint.config.mjs`, a new test under `src/`.
- Small source edits (unused variables, an irregular-whitespace regex literal, eslint-disable comments) with
  no runtime behaviour change.

## Assumptions

- The task lists no capabilities; lint is developer tooling with no app behaviour, but acceptance criteria
  must be specified, so a new `code-linting` capability holds them.
- `eslint-plugin-react-hooks` v7 is used with only `rules-of-hooks` and `exhaustive-deps` enabled
  explicitly, not its `recommended` preset, which in v7 also turns on React Compiler rules this app does not
  use. Since those rules were never enabled, they are not "turned down" presets needing comments.
- `@typescript-eslint/no-explicit-any` is downgraded to `warn` (34 existing uses across main-process code
  and tests; removing them is a typing refactor out of scope).
- Unused-variable rule is relaxed to allow `_`-prefixed names and rest-sibling omissions, the codebase's
  existing convention for dropping a field (`const { x: _, ...rest } = o`).
