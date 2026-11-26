## Why

Review of `t043-e2e-screenshots` found ways a green e2e run could be wrong or harmful: checks that skip
when their element is missing (so a renamed class passes silently), no check that every screenshot was
written, a user-data override that accepts the developer's real profile directory (seeding would overwrite
its config), and links that would still open in the system browser during e2e.

## What Changes

- The card-search and study-history checks fail, with a clear message, when their element is missing.
- The run fails unless each theme wrote exactly the expected set of screenshot names.
- The e2e switch refuses a user-data directory that doesn't resolve (after symlinks) under the OS temp directory.
- In e2e mode, a link the renderer asks to open externally is recorded as blocked instead of opened; the run
  triggers one and asserts it was recorded and not opened.
- Fixed sleeps are replaced with DOM-condition waits where one exists.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `code-linting`: tightens the e2e switch and e2e run requirements added by `t043-e2e-screenshots`.

## Impact

`e2e/run.mjs`, `src/main/e2e/switch.ts`, `src/main/e2e/run.ts`, `src/main/e2e/stubs.ts`, `src/main/index.ts`,
`src/main/e2e/e2e.test.ts`, README.

## Assumptions

- "Under the OS temp directory" means strictly inside it (not the temp directory itself), compared after
  `realpath` on both sides; the directory must already exist (the runner creates it with `mkdtemp`).
- A short fixed pause before each screenshot stays, to let CSS transitions finish; there is no DOM condition for it.
