# Design

## Context

See proposal.md for why. The window runs with `contextIsolation: true`, `nodeIntegration: false` and (today)
`sandbox: false`; its CSP is `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:`. Card
text references images as `![alt](media:<64-hex>)`, and `mediaRefs` in `src/shared/richText.ts` lists the hashes a
text really references (not those inside code or after an escape). The card renderer (T-096) is built in parallel
and is not on this branch's base.

## Goals / Non-Goals

**Goals:** a store that can only ever hold PNG/JPEG/GIF/WebP bytes; a protocol that can only ever read a stored,
hash-named file; a start-up sweep that never removes an image a card, note or draft still needs.

**Non-Goals:** the image picker/paste UI in the editors, images in backups (another S-021 task), image import from
deck packages (T-101..T-103), turning the renderer sandbox on.

## Decisions

### Type detection by magic bytes

`sniffImage(bytes)` checks the leading signature only: PNG `89 50 4E 47 0D 0A 1A 0A`, JPEG `FF D8 FF`, GIF
`GIF87a`/`GIF89a`, WebP `RIFF????WEBP`. The type a caller claims is never consulted, and the stored and served type
is the detected one. SVG (text, and able to carry script) has no signature here, so it is refused like any other
unknown bytes. Alternative: a full decoder check (nativeImage) — rejected; it adds a native dependency to the
service and the browser decodes the image anyway; a file with a valid signature but corrupt body simply fails to
load and shows the placeholder.

### Storage

Files are `<userData>/media/<hash>` with no extension, so a name can only ever be 64 hex characters. `add`:
check size, sniff, hash, and if a file with that name and the same size exists, skip the write; otherwise write
`.tmp-<hash>-<random>` with `wx` and `renameSync` it into place (atomic on one file system). The row is upserted
after the file (`ON CONFLICT(hash) DO UPDATE SET created_at = excluded.created_at`), so a row never names a file
that was not written, and a re-add restarts the 24-hour grace. The service is synchronous: images are at most 5 MB
and every other repo call is synchronous too.

### Protocol

`protocol.registerSchemesAsPrivileged([{ scheme: 'vr-media', privileges: { standard: true, secure: true } }])` at
module load of `src/main/index.ts`, before `ready`, as Electron requires.

- `standard`: the URL is parsed as `scheme://host/path` with the path normalised, so `vr-media://m/../study.db`
  becomes `vr-media://m/study.db` before the handler sees it, and `host` is meaningful (we require `m`).
- `secure`: the scheme counts as a secure context, so an image from it is not mixed content in the app page.
- Not `bypassCSP`: the page CSP must still list it, and only `img-src` does. Not `supportFetchAPI` and not
  `corsEnabled`: page script cannot `fetch()` media bytes or read them cross-origin; only `<img>` loads them. Not
  `stream`: responses are small, whole buffers. Not `allowServiceWorkers`.

The handler (`protocol.handle('vr-media', …)`, registered after ready before the window opens) delegates to
`mediaResponse(media, url, method)`, a pure function in the media service module so it is unit-tested without Electron. It
parses the URL and answers 404 unless: protocol `vr-media:`, host `m`, no username/password/port, no query or
fragment, pathname exactly `/<64 lowercase hex>`, the row exists and the file exists. The file path is built only
from the validated hash (`join(mediaDir, hash)`), never from the URL text, so nothing outside the media folder can
be named. Only GET and HEAD are served. The 200 response carries the row's mime as Content-Type,
`X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` (if the image is ever
opened as a document it can run nothing) and `Cache-Control: no-store`.

### IPC

`media:add` is `z.tuple([z.instanceof(Uint8Array).refine(b => b.byteLength <= MEDIA_MAX_BYTES, 'Image is larger
than 5 MB')])`. Electron's structured clone delivers a renderer `Uint8Array` as a `Uint8Array` in main. The
handler returns the hash string; the renderer builds the reference with `mediaRef(hash, alt)`.

### Sweep

`MediaService.sweep(now)` runs in `AppContext.start()` (after the e2e seed, before the queue). It collects
referenced hashes with `mediaRefs` over every `cards.question`/`cards.answer`, every string value in
`notes.fields_json` (falling back to the raw JSON text if it does not parse, so a broken note never loses images)
and every `exam_answers.question`/`answer_key` (past results keep their pictures). Then:

- rows with `created_at` older than 24 h and not referenced: delete the file (if any), then the row;
- hash-named files with no row, older than 24 h by mtime and not referenced: delete;
- `.tmp-*` files older than one hour: delete (a crashed write);
- any other name: left alone.

Per-file errors are logged and skipped; the sweep never throws into start-up.

### Rendering

`MediaImage({ hash, alt })` renders `<img className="media-image" src="vr-media://m/<hash>" alt={alt}>`; on
`error` it switches to `<span className="media-missing" role="img" aria-label="Missing image: <alt>">` showing
"Missing image" and the alt. T-096's RichText image node can render `<MediaImage hash alt />` directly.
`MediaText({ text })` is a stand-in until RichText lands: when `mediaRefs(text)` is empty it returns the text
unchanged (identical to today), otherwise it walks `parse(text)` and renders images with `MediaImage` and the rest as
plain text. It is used only in the card page heading, which is where the e2e screenshot shows an image.

## Risks / Trade-offs

- [A newer backup restored after a sweep may reference swept images] → images in backups are a separate task; the
  placeholder keeps the screen usable meanwhile.
- [`sandbox: false` stays] → unchanged here; the protocol does not depend on it, since every check is in main.
- [MediaText duplicates a little of RichText] → it is deliberately minimal and replaced at merge with T-096.
- [Upsert refreshes `created_at`] → an image's "added" time is its latest add, which is what the grace needs.

## Migration Plan

Migration 21 only creates the `media` table; rollback is dropping it (files under `media/` are then unused). Older
databases simply have no images.
