## 1. Main side

- [x] 1.1 `PackageImportService.open` supersedes an open in flight and `commit` closes the session on success; verified by service tests (two quick opens leave one worker; no worker after commit)
- [x] 1.2 Preview images: worker `previewImage` request, `PackageSession.previewImage`, `PackageImportService.image` (store URL, else `data:` URL, else null) and the `packageImport:image` channel; verified by service and ipc tests (drawn image not stored)

## 2. Renderer

- [x] 2.1 `MediaImage` optional source context with a preview placeholder; verified by MediaImage tests
- [x] 2.2 `PackageImport.tsx` in `ImportPanel`: choose, progress + Cancel, preview (counts, mappings, skips, samples, history checkbox, modes), re-plan, commit summary via `onImported`, errors, focus and announcements; verified by `PackageImport.test.tsx`
- [x] 2.3 Library flash appends the package summary; styles in their own section; verified by tests and e2e

## 3. e2e and checks

- [x] 3.1 e2e: package with maths and a real image, next-pick probe, keyboard walkthrough package step, UI error/history-off run, new shots in `EXPECTED_SHOTS` checked in both themes; verified by `npm run e2e`
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run licenses:check`, `openspec validate --specs --strict` and the change validate pass
