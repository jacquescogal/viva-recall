# Proposal

## Why

Reviews of the deck package import work left a few gaps. The most serious is data safety: opening a package while a
commit is still running (for example after leaving the Library and coming back mid-commit) closes the session the
commit is using, so the commit fails part-way through its image reads. The app-level announcement region also loses
messages: a restore notice can overwrite an import summary that hasn't been read yet, and a second identical summary
isn't announced again. A few performance items are left too: the commit prepares its insert statements once per card,
and deck paths are rebuilt from the top for
every deck, which is quadratic for deep chains.

## What Changes

- Package import service: `open` (and the file dialog before it) is refused with a readable message while a commit is
  running. The commit is left alone and completes. A cancel stops a running commit only when it brings the cancel
  token the commit request sent; a close does nothing then, and no preview image is read from the package.
- Commit cost: the imported-card and history insert statements are prepared once, not once per card. The duplicate
  key stays computed on the main thread from each card's question, because the package worker's output isn't trusted
  for it.
- Manual-mode imported cards use the same "ready, manually marked" state as Write cards' manual cards.
- Deck path building (`deckPathMap`) is memoised, so it is linear for deep chains. A cycle still ends the path.
- IPC: `cards:list` accepts an empty argument list.
- App announcement region: each announcement is added as its own entry, so identical summaries are each announced and
  the restore notice never replaces an import summary. The restore notice is still announced once per notice.
- A failed restore-notice Dismiss error is cleared when the Library is entered again.
- Library: the post-import deck expansion uses a functional update, so it builds on the latest expanded list.
- Package panel: when a sample image read closes the package, the panel shows the closed state, even if a re-plan was
  started since. It ignores this while a commit runs or after another package was opened or the panel was closed.
- Tests: the main-thread tick-gap checks in `readPackage.test.ts` allow 250 ms (they flaked at 100 ms under a loaded
  full-suite run), and the media-file sequence bomb is timed from its decode worker's start;
  imported relearning lapses count toward leech status; App test that the restore notice isn't re-announced on
  a second Library visit; the no-op `.sort()` in `prompts.test.ts` is dropped.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-package-import`: opening is refused while a commit runs; imported lapses count toward leech status; import
  announcements are never lost or merged; the panel shows a package closed by a sample image read.
- `card-import-export`: deck paths are built in linear time for deep deck chains.

## Impact

- `src/main/services/packageImport.ts`, `src/main/ipc.ts` (open refused while committing).
- `src/main/import/package/types.ts` (`busy` error code); `src/shared/types.ts` (`cancelToken` on commit options).
- `src/main/services/cards.ts`, `src/main/db/repo.ts` (small, contained edits: statements prepared once,
  `MANUAL_READY`).
- `src/main/import/plan.ts` (`deckPathMap`).
- `src/shared/ipc.ts` (`cards:list`; `packageImport:cancel` takes an optional cancel token).
- `src/renderer/src/App.tsx`, `screens/Library.tsx`, `screens/PackageImport.tsx`.
- Tests: `packageImport.test.ts`, `plan.test.ts`, `ipc.test.ts` (shared and main), `readPackage.test.ts`, `App.test.tsx`, `PackageImport.test.tsx`,
  `prompts.test.ts`, the e2e announcement check.
- No new IPC channel, migration, dependency or model call.

## Assumptions

- "Refused while a commit runs" covers the open's file dialog too: the refusal comes before the dialog, so the user
  isn't asked to pick a file that can't be opened. The service also re-checks at `open`, in case a commit started
  while the dialog was showing. The refusal uses a new `busy` error code. The panel shows it as a closed state with its
  message, and focus goes to "Choose deck package…", as for other open errors.
- Only `open` is refused. A running commit is stopped only by a cancel carrying that commit's own token, and only before its
  transaction; any other cancel, close or image read leaves it alone. A remounted panel never calls cancel or close unless it opened a package itself.
- "Queue or append": announcements are appended as separate entries in one polite live region (not atomic), so
  screen readers read each addition and never drop an earlier one. The region keeps the latest five entries.
- The task's "compute questionKey in the package worker" item is dropped on review: a worker-supplied key could be
  forged to import exact duplicates of stored questions, so main always computes it (the cost is small next to the
  inserts).
- A commit's cancel token is a random id the panel makes per commit. The panel sends it with its own cancels, so
  only the panel that started a commit can cancel it. A commit without a token can't be cancelled by anyone.
- "Prepared once per import": the two statements are prepared on first use and kept by the repository, so every later
  import reuses them too.
- The Dismiss error clearing and the `cards:list` change are implementation fixes, without spec-level behaviour in
  this task's capabilities. The Dismiss error is cleared on each entry into the Library.
