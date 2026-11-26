# Tasks

## 1. Review fixes

- [x] 1.1 Switch `eslint.config.mjs` from `tseslint.config()` to `defineConfig` from `eslint/config`, keeping the same blocks and comments; verify `npm run lint` still exits 0 with the same counts
- [x] 1.2 Make the exhaustive-deps test check that the warning is present at severity 1 and that no message has severity 2; verify it passes under `npm test`
- [x] 1.3 Add a test that `isPathIgnored` is true for out/, dist/, .foreman/, coverage/ and node_modules/ paths and false for a src/ file; verify it passes under `npm test`, and that `npm run typecheck` passes
