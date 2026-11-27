# Design

## Context

The parser (`src/shared/richText.ts`, `mediaRef`), the renderer (`RichText`, `ClozeText`, `MediaImage`) and the store
(`MediaService.add`, IPC `media:add(Uint8Array)` returning the hash) exist. Write cards (`Author.tsx`) and the card
page forms (`screens/cardEdit/`) are controlled `<textarea>`s. The native file dialog pattern is `IpcHost` in
`src/main/ipc.ts` (`pickDatabaseFile`, stubbed in e2e by `src/main/e2e/run.ts`). Cloze is about to become one card
per passage (T-106), so nothing here may depend on gap numbers.

## Goals / Non-Goals

**Goals:** one reusable piece that every editor uses for paste, drop, the file dialog and the preview; keyboard
reachable; the main process never trusts a renderer path.

**Non-Goals:** an alt text dialog, image resizing or cropping, a WYSIWYG editor, drag-to-reorder, clipboard images
in Study answers.

## Decisions

- **`useImageInsert(fields)` + `<ImageTools>` in `components/ImageInsert.tsx`.** The hook takes the editor's fields
  (`key`, `label`, `ref`, `value`, `set`), returns `bind(key)` props for each textarea (`onFocus`, `onPaste`, `onDrop`,
  `onDragOver`) and the state `<ImageTools>` draws: the "Insert image…" button, the Preview toggle (`aria-pressed`),
  a polite live status line (`aria-live`, not `role="status"`, which the card page already uses), an error line (`role="alert"`) and, when on, the preview region. Each editor keeps
  its own keys and state; the hook only calls `set` with the new text. Alternative: a wrapping `<ImageTextarea>`
  component, rejected because the editors' textareas carry many props and refs already (gap keys, Enter rules).
- **Insertion at the caret.** The field's selection is read when the store answers, not when the add starts (a blurred
  textarea keeps its selection), and the reference replaces it; a layout effect then puts the caret after the
  reference once the new value is rendered, focusing the field. Reading it late means text typed while media:add is
  pending is kept and the reference lands at the caret as it is then; the field is never made read-only. Alternative:
  saving the selection at the start and shifting it by later edits, rejected as more state for no clearer result.
- **Checks before IPC.** The renderer refuses a file whose stated type is not PNG/JPEG/GIF/WebP (a file with no
  stated type is left to main's byte check) or whose size is over
  `MEDIA_MAX_BYTES` without sending it; the main side still sniffs the bytes and its refusal is shown as is. The
  unsupported-type message moves to `src/shared/media.ts` (re-exported from `services/media.ts`) so both sides say the
  same thing.
- **`media:pickImage` channel.** Main asks `host.pickImageFile(win)` for a path (dialog filtered to png/jpg/jpeg/gif/
  webp), checks its size with `stat` before reading (over 5 MB is refused unread), reads it and calls `media.add`,
  returning the hash or null when cancelled. The renderer never sends a path. `pickImageFile` is optional on
  `IpcHost` (falls back to the desktop dialog) so existing host stand-ins keep compiling. The e2e stub counts picks and
  returns the fixture image next to `fixture.json`.
- **Preview.** Default preview draws each field with `RichText` under its label. The cloze editors pass their own:
  `ClozeText` with no gap highlighted (`n = 0`) when the passage parses, else `RichText`, plus the extra.
- **MediaImage.** Tracks the hash that failed instead of resetting a boolean in an effect, so a new hash renders the
  image on its first frame.

## Risks / Trade-offs

- [Chromium only exposes some clipboard images as files] → a paste without files falls through to text paste, so
  nothing breaks; the e2e run pastes a real clipboard image written through Electron's clipboard.
- [Images stored before saving can be left unreferenced] → covered by the existing 24-hour orphan sweep grace.
- [Drop position is not the caret under the pointer] → the reference goes at the field's caret; textareas give no
  reliable point-to-offset mapping.
