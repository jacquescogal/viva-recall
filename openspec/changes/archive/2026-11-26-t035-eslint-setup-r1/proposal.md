# Proposal

## Why

Review of `t035-eslint-setup` found three minor issues: the lint config uses `tseslint.config()`, which is
deprecated in the installed typescript-eslint 8.x; one lint test asserts an exact message list and breaks if an
unrelated warning appears; and the `code-linting` scenario "Build output and tool state are not linted" has no
test.

## What Changes

- Build `eslint.config.mjs` with ESLint core's `defineConfig` (from `eslint/config`), keeping the same blocks
  and comments.
- Make the exhaustive-deps test check that the warning is present at severity 1 and that no message is an error.
- Add a test that `ESLint#isPathIgnored` is true for paths under `out/`, `dist/`, `.foreman/`, `coverage/` and
  `node_modules/`, and false for a `src/` file.

## Capabilities

### New Capabilities

### Modified Capabilities

None. The `code-linting` requirements are unchanged; this change only switches the config helper and adds
tests for existing scenarios, so `.openspec.yaml` sets `skip_specs: true`.

## Impact

`eslint.config.mjs` and `src/main/lint.test.ts` only. Lint results, tests and runtime behaviour are unchanged.
