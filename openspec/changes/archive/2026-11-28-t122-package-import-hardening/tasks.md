# Tasks

## 1. Main process

- [x] 1.1 Refuse `packageImport:open` (before the dialog, and in `open`) while a commit runs; `busy` error code; only the commit's cancel token stops it, close and image reads leave it alone; service tests with a commit in flight
- [x] 1.2 Prepare imported-card/history statements once (question key kept on the main thread); `MANUAL_READY` in `importPackage`
- [x] 1.3 Test that imported relearning lapses give the card its lapses and leech status
- [x] 1.4 Memoise `deckPathMap`; 20,000-deep chain and cycle tests
- [x] 1.5 `cards:list` accepts `[]`; IPC test

## 2. Renderer

- [x] 2.1 App announcements as appended entries (identical summaries re-announced; restore notice doesn't overwrite); clear the Dismiss error on entering the Library; App tests incl. no re-announce on a second visit
- [x] 2.2 Library post-import `setExpanded` functional update; package panel shows closed when the latest image read closed the package; panel test

## 3. Checks

- [x] 3.1 Drop the no-op `.sort()` in `prompts.test.ts`; update the e2e announcement check; run test, typecheck, lint, e2e and strict validation
