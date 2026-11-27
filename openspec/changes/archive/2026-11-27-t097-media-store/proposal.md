# Proposal

## Why

Cards can now reference images as `![alt](media:<hash>)` (card-formatting), but nothing stores the image bytes or
lets the window show them. Images need a local store that accepts only safe raster formats, a way for the renderer
to load them that can never be turned into a general file reader, and a clean-up so images dropped from every card
do not pile up on disk.

## What Changes

- Migration 21 adds a `media` table: `hash` (SHA-256, primary key), `mime`, `bytes`, `created_at`.
- New main-process media service (`src/main/services/media.ts`):
  - `add(bytes)` detects the type from magic bytes (PNG, JPEG, GIF, WebP only; no SVG), refuses anything over 5 MB,
    hashes the bytes with SHA-256, writes `userData/media/<hash>` through a temporary file and a rename, skips a file
    already stored, upserts the row and returns the hash;
  - `has`, `path`, `get` and `sweep` (see below).
- A privileged `vr-media` scheme, registered before the app is ready and handled with `protocol.handle`, serves
  exactly `vr-media://m/<64-hex>` for a hash with both a row and a file, with the stored Content-Type,
  `X-Content-Type-Options: nosniff` and a restrictive CSP. Every other URL gets 404 and reads nothing.
- The renderer CSP gains `vr-media:` in `img-src` only.
- New IPC channel `media:add` taking a `Uint8Array` (zod-checked, at most 5 MB) and returning the hash. The app
  context owns a media service whose folder is `media` under the user-data folder.
- At start-up the sweep removes each stored image that no card question or answer, no note field and no exam
  question snapshot references (found with `mediaRefs`) and that was added more than 24 hours ago, so an image
  added to an unsaved draft survives.
- Rendering: a small `MediaImage` component shows `<img src="vr-media://m/<hash>" alt=…>` and, when the image fails
  to load, a "missing image" placeholder showing the alt text. Until the card renderer (T-096) lands, the card
  page heading uses a minimal stand-in (`MediaText`) that renders image references in a card's text with
  `MediaImage` and leaves text without images exactly as before.

## Capabilities

### New Capabilities

- `card-media`: storing card images, serving them to the window safely, showing them (or a placeholder) on cards,
  and sweeping images no card uses.

### Modified Capabilities

(none)

## Impact

- New: `src/main/services/media.ts` (+ tests), `src/shared/media.ts` (limits and allowed types),
  `src/renderer/src/components/MediaImage.tsx` (+ tests), an e2e image fixture.
- Changed (additive): `src/main/db/migrations.ts` (21), `src/main/db/repo.ts` (media rows and reference texts),
  `src/main/context.ts` (`media`, `mediaDir`, sweep in `start`), `src/main/index.ts` (scheme registration and
  handler), `src/shared/ipc.ts` + `src/main/ipc.ts` (`media:add`), `src/renderer/index.html` (CSP),
  `src/renderer/src/screens/CardDetail.tsx` (heading), `src/renderer/src/styles.css` (own section), e2e seed and
  runner.
- No new dependency.

## Assumptions

- The card renderer `RichText.tsx` (T-096) is not on this branch's base, so image rendering ships as the
  self-contained `MediaImage` component for RichText's image node to use; `MediaText` on the card page heading is
  a stand-in for the e2e screenshot that the lead replaces with RichText at merge.
- Re-adding bytes already stored refreshes the row's `created_at`, so the 24-hour grace counts from the latest add:
  an image re-inserted into a new draft is not swept on the next start even if its first add was long ago.
- Exam question snapshots (`exam_answers.question` and `answer_key`) also count as references, so past exam results
  keep their images. Multiple-choice options are not scanned (images are allowed in questions and answers only).
- Stray files in the media folder that look like a stored image but have no row (a crash between the write and the
  row) are swept by file age with the same 24-hour rule; leftover temporary files older than an hour are removed;
  any other file name is left alone.
- An over-limit `media:add` is refused at the IPC boundary by zod with the message "Image is larger than 5 MB";
  the service refuses it again with the same message for in-process callers.
- The served response carries `Cache-Control: no-store`, so a deleted image shows the placeholder on the next load
  rather than a cached copy.
