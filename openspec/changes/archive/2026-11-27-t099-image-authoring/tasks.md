# Tasks

## 1. Main side

- [x] 1.1 Add `media:pickImage` (shared/ipc.ts), `IpcHost.pickImageFile` with the desktop dialog, size check before reading and `media.add` in main/ipc.ts; move the unsupported-type message to shared/media.ts. Verify: ipc.test.ts covers pick, cancel, over-size and non-image refusals.
- [x] 1.2 E2e stub `pickImageFile` (main/e2e/run.ts, wired in main/index.ts) that counts picks and returns the fixture image. Verify: e2e.test.ts.

## 2. Renderer

- [x] 2.1 `components/ImageInsert.tsx`: `useImageInsert` (paste, drop, caret insertion, last-focused field, refusals) and `<ImageTools>` (Insert image…, Preview toggle, status and alert, preview region). Verify: ImageInsert.test.tsx.
- [x] 2.2 MediaImage tracks the failed hash, so a new hash never shows the old placeholder. Verify: MediaImage.test.tsx.
- [x] 2.3 Wire into Write cards (all modes) and the card page forms (Edit card, cloze passage form, Options form), with cloze previews; list Ctrl/⌘+V in the help. Verify: Author.test.tsx (Tab orders, paste, insert), CardDetail/cardEdit tests (cloze extra image saved).

## 3. End to end

- [x] 3.1 e2e: paste a real clipboard PNG into Write cards' Question and preview it (screenshot `write-image-preview`); add an image to a cloze card's Extra on its card page, save and see it in Study when revealed. Verify: `npm run e2e`.
- [x] 3.2 Keyboard walkthrough step: Insert image… into the cloze Extra, Preview on, image drawn. Verify: `npm run e2e` in Light and Dark.
- [x] 3.3 Run `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --specs --strict` and `openspec validate t099-image-authoring --strict`.
