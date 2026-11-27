# Design

## Context

T-104 added `PackageImportService` and the `packageImport:open|preview|commit|cancel|close` channels. `open` shows
the main-side dialog and returns `{ fileName, plan }` or null. The plan's samples hold `media:<hash>` references to
images that are checked, but not stored until the commit. `RichText` draws images through `MediaImage`, which loads
`vr-media://m/<hash>` and shows "Missing image" when that fails. So an image that isn't stored yet would look
missing. The page CSP allows `data:` images.

## Decisions

### Panel structure

`ImportPanel` keeps its delimited file field as the first field, so the panel still opens with focus there (existing
keyboard scenario). A "Deck package (.apkg)" row follows with the "Choose deck package…" button. The package flow
lives in a new `PackageImport.tsx`, which `ImportPanel` renders. When a package is open, the delimited preview is
hidden. Choosing a delimited file closes the package. Choosing a package clears the delimited file.

`PackageImport` is a small state machine: `idle`, `opening`, `preview` (with `replanning` and `committing` flags),
and `closed` (with a message: cancelled, timed out or failed). Every request carries a sequence number, so the
reply to a superseded or cancelled request is ignored. A live region (`role="status"`) is always rendered and its
text changes for each phase: "Opening the deck package (.apkg)…", "Updating the preview…", "Importing…",
"Preview ready: N cards to import", "Import cancelled…". Errors are shown in a `role="alert"` notice.

### Focus

- Open: the trigger keeps focus while the dialog and the read run. It is never `disabled`, because a disabled
  focused button drops focus to the body. Instead it sets `aria-disabled="true"` and ignores activation. When the
  preview arrives, `landOn` focuses its heading (the file name).
- Re-plan: the changed select keeps focus. The preview stays mounted and only its contents change. Cancel is shown
  next to the progress text.
- Cancel or a failed open/re-plan: focus moves to "Choose deck package…".
- Import buttons, like the trigger, use `aria-disabled` while busy, so the pressed button keeps focus during the
  commit and after a failed one (the error is a `role="alert"`). While a commit runs, the panel reports busy:
  ImportPanel ignores Close, Esc and file picks, and the Library ignores "Close import". If the panel unmounts
  anyway (the user leaves the Library), the commit is not cancelled and its summary still reaches `onImported`.
- Commit: the panel closes, and the Library's flash, which already takes focus, shows the summary.
- Closing the panel (Close, or Esc via `useInlinePanel`) calls `packageImport:cancel` on unmount. That also closes
  an idle package.

### Summary

`onImported(result, mode, details?)` gets an optional list of extra phrases. Library appends them to its flash with
" · ". The package import passes the history entries kept (or "no review history"), the images, the duplicates
skipped, the suspended cards, and the history entries left out by the cap. The deck navigation is the text import's.

### Preview images: read from the package, not stored

New channel `packageImport:image(hash)` (the hash is validated as 64 hex) leads to `PackageImportService.image`:

- If `media.has(hash)`, it returns the store's `vr-media://` URL.
- Otherwise the session asks the worker for the checked image with that hash (new `previewImage` request). The
  worker reads it again with `readPlannedImage` (size and hash checked) and returns it with its MIME type. The
  service returns a `data:<mime>;base64,…` URL.
- If the package has no such checked image, it returns null.

Each call has a 30 s limit. A read that fails, or a package that is closed, also gives null, and so does a call
cancelled as part of a cancel (the renderer ignores it then).

`MediaImage` gets an optional `MediaSourceContext`, a resolver from hash to `string` (src), `null` (unavailable)
or `undefined` (still loading). Without a provider it behaves exactly as before. `PackageImport` provides a
resolver backed by a cache keyed by hash, so a re-plan doesn't fetch again. A `null` source is drawn as a
placeholder labelled "Image not shown in the preview".

Alternatives:
- Storing the sample images in the media store at preview time. Rejected: the preview would write to the store
  before the user confirmed, and an abandoned preview would leave files behind until a sweep.
- A placeholder for every image. Rejected: the acceptance asks for the image to be drawn.
- `blob:` URLs. Rejected: the CSP doesn't allow them, and `data:` needs no CSP change.

### Service fixes (T-104 review)

- `open()` aborts the controller of any open still in flight (`this.opening`), as a cancel, before closing the
  current session. The superseded `PackageSession.open` rejects as cancelled and closes its worker: either right
  away, or once the worker answers the cancel or the grace period ends. If the superseded open had already set
  `this.session`, the newer open's `close()` closes it. Only the latest open may set `this.session`.
- A cancel that arrives while main's file dialog is showing finds nothing running. So the `packageImport:open`
  handler takes `openTicket()` (a count of `cancel()` calls) before the dialog and passes it to `open(path, ticket)`,
  which refuses as cancelled if a cancel happened since.
- `commit()` closes the session after `importPackage` returns, if it is still the current session. The worker and
  the package contents it holds are released at once. A failed commit keeps the session, so the panel can retry.

### e2e

`E2E_PACKAGE` gains maths in note 1's answer, and the picked package carries the fixture PNG with one trailing byte
(the old 12-byte PNG can't be decoded; the trailing byte, which decoders ignore, makes it a different image from the
one the fixture and Insert image… store), so "an image drawn" from the package can be checked by `naturalWidth` and
its `data:` source. The probe gets `nextPackagePick(kind)`
('tooLarge', a sparse 501 MB file, or 'unreadable', a text file named .apkg) for the next pick only.

- The keyboard walkthrough (both themes) gets a "package import" flow at the end, so earlier flows' counts are
  unchanged. With keys alone it opens the panel, picks the package, checks the counts, mapping, maths and image,
  takes the `library-package-preview` shot, changes the question field with the arrow keys, sees the samples follow,
  and imports as manual with history on. It then checks the flash, focus on the flash, the review log through IPC,
  and that no shown text names another app.
- The IPC-only `packageImportRun` becomes a UI run per theme on its own fresh app. It checks the too-large and
  unreadable errors inline (shot `library-package-error`), then imports with history off and checks that the cards
  are new with no log.

## Risks / Trade-offs

- [A `data:` URL of a 5 MB image is about 6.7 MB over IPC] → only the samples' images (at most five samples) are
  fetched, each once per session.
- [A preview image read that passes its time limit closes the session (session rule)] → the limit is 30 s for at
  most 5 MB, already read once at open; the panel then shows the closed state and offers to re-open.
- [`aria-disabled` without `disabled` still lets a click through] → the handler ignores activation while opening.
