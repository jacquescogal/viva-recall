# Tasks

## 1. Store

- [x] 1.1 Migration 21 (`media` table) and repo methods for media rows and reference texts; verify with the media service tests
- [x] 1.2 `src/shared/media.ts` and `src/main/services/media.ts`: `sniffImage`, `add`, `has`, `get`, `path`; tests for the type, size, same-image-twice and nothing-written scenarios

## 2. Protocol and IPC

- [x] 2.1 `mediaResponse` (200 with mime, nosniff, CSP; 404 for unknown hash, traversal, encoded traversal, query, other host) with tests; scheme registered before ready and handled in `src/main/index.ts`; `vr-media:` in img-src only (CSP test)
- [x] 2.2 `media:add` channel (zod `Uint8Array`, 5 MB cap) and `AppContext.media` with `mediaDir`; IPC test for two adds giving one file, one row, one hash and for refused bytes

## 3. Sweep

- [x] 3.1 `sweep` over cards, notes and exam snapshots with `mediaRefs`, run in `AppContext.start`; tests for the referenced / old / recent scenario, notes, code, stray and temp files

## 4. Rendering and e2e

- [x] 4.1 `MediaImage` (image, missing-image placeholder) and the `MediaText` stand-in on the card page heading, with component tests; styles in an own section of styles.css
- [x] 4.2 e2e: fixture card with a seeded image and one with a missing image; card-page screenshots in light and dark, protocol 404 checks from the window, `media:add` over real IPC
- [x] 4.3 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t097-media-store --strict` and `openspec validate --specs --strict` pass
