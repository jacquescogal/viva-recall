## 1. Summary never navigates

- [x] 1.1 App holds a pending Library flash and an app-level live region; Library reports imports through `onImportDone` and focuses a flash brought with `focusFlash`; verified by the App test (commit resolves while Write cards shows a draft: no navigation, draft intact, announced, flash on the next Library visit)

## 2. Minors

- [x] 2.1 `PackageImportService.image` rejects as cancelled when the read closed the package, and the panel shows the closed state at once; verified by service and panel tests
- [x] 2.2 Re-plans are coalesced (latest choice after 200 ms) with functional state updates; verified by a panel test (three quick changes, one plan)
- [x] 2.3 `npm test`, typecheck, lint, e2e, licenses:check, `openspec validate --specs --strict` and this change's validation pass
