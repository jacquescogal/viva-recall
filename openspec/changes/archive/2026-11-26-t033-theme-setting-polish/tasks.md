# Tasks

## 1. Main process

- [x] 1.1 Rename the settings key to `appearance.theme` in `src/main/windowTheme.ts` and add a reader that falls back to the legacy `theme` key; use it in `src/main/index.ts` (verify: windowTheme.test.ts legacy-fallback test)
- [x] 1.2 Make the `appearance:setTheme` handler reject values other than light/dark/system before storing (verify: ipc.test.ts)
- [x] 1.3 Add `src/main/ipc.test.ts` driving `buildHandlers` with a memory repo: 'dark' stores `appearance.theme`, an invalid value throws and stores nothing (verify: `npm test`)

## 2. Renderer

- [x] 2.1 Ref-guard and document the once-on-mount mirror in `ThemeControl.tsx` (verify: `npm run typecheck`; no DOM test harness exists in the repo, so this is checked by review)

## 3. Verification

- [x] 3.1 `openspec validate t033-theme-setting-polish --strict`, `npm test` and `npm run typecheck` pass
