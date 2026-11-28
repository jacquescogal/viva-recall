# Design

## Context

`PackageImportService` holds one `PackageSession` (a worker). `open` closes the current session first. `commit` keeps
using its session across several awaits (prepare, then each image read) before the synchronous transaction. So an
`open` that arrives in between closes the session under the commit. The panel only stops itself from doing this
while it is mounted (it ignores Choose while committing). A panel mounted again after the user comes back to the
Library knows nothing about the running commit.

## Goals / Non-Goals

**Goals:** make the running commit safe from a new open, never lose app announcements, close the listed performance
gaps, and keep edits to `cards.ts` and `repo.ts` small (other tasks change those files in parallel).

**Non-Goals:** reworking the panel's phases, or moving more of the commit into the worker.

## Decisions

- **Commits tracked in the service.** `commit` records itself in `commits` for the duration of its `run`.
  `assertCanOpen()` throws `PackageError('busy', …)` while any runs. The IPC handler calls it before showing
  the file dialog, and `open` calls it again first thing. `busy` is a new `PackageErrorCode`. The session's
  worker-code list doesn't include it, because only the service raises it.
- **Statements prepared once.** `Repo` keeps the imported-card, review-log and schedule statements in a lazily filled
  private field. `insertImportedCard`/`insertImportedHistory` keep their signatures, so the existing test spies and
  the parallel tasks' edits are unaffected.
- **Question key stays on the main thread.** The worker handles hostile package data, so its output isn't trusted
  for the duplicate check: a forged key could import exact duplicates of stored questions. `importPackage` always
  computes `questionKey(c.question)` itself.
- **Only the commit's own request stops it.** `commits` maps each running commit's controller to the cancel token
  its request brought. `cancel(token)` spares every commit whose token is missing or different, aborting only the
  other calls in progress and keeping the session. IPC `close()` does nothing while a commit runs, and `image()`
  answers null without reading from the package then (a read that passed its time limit would close the session).
  The panel makes a random token per commit and sends it with its own cancels.
- **`MANUAL_READY`.** The manual branch of `importPackage` passes `MANUAL_READY` (spread into the repo options).
- **Memoised `deckPathMap`.** For each deck not yet resolved, walk up to the first resolved ancestor, the top, a
  missing parent, or a deck already on this walk (a cycle). Cycle members get the old walk-until-repeat path, so the
  cycle behaviour is unchanged. Walking costs the cycle's length squared, but cycles only come from damaged data. The
  rest of the walk is then resolved top-down, as `parentPath + sep + name`. V8 concatenation builds ropes, so this
  is linear in the number of decks.
- **Announcements as entries.** App keeps `announcements: { id, text }[]` (the latest five) and renders each as its
  own element in a polite live region with `aria-atomic="false"`. A new entry is a new DOM node, so it is announced
  even when its text repeats, and older entries are never replaced.
- **Dismiss error.** An effect on entering the Library (`onLibrary` turning true) calls `dismissRestore.setError(undefined)`.
- **Panel image close.** A `shown` ref counts package changes: it is bumped by `closeWith`, by reset, and by a
  successful open. Each image request captures it. On a closing failure, the panel calls `closeWith` if the count
  still matches and no commit runs, and bumps `seq` first, so a pending re-plan's answer is ignored. While an open is
  in flight (its file dialog showing), the reason is kept. If the dialog is then cancelled (the old package stays
  shown), the panel closes with that reason.
- **`cards:list`.** `z.union([z.tuple([]), …])`, like `decks:list`.

## Risks / Trade-offs

- Appending announcements leaves earlier texts in a visually hidden region. Screen readers don't re-read them
  (relevance is additions), and the region is capped at five entries.
- Cached statements tie to the connection. `Repo` owns its `db` for life, so this is safe.
