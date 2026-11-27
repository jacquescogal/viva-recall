# Proposal

## Why

Cards can already show stored images and formatted text, but there is no way to put an image into a card or to see how
the formatting will look before saving: the only route is typing a `![](media:<hash>)` reference by hand. Writers need
to paste, drop or pick an image straight into the field they are writing, and check maths and images in a preview.

## What Changes

- The question and answer fields of Write cards (free text, the multiple-choice Question, the cloze Passage and Extra)
  and of the card page's edit forms (Edit card, the cloze passage form, the Question of the multiple-choice Options
  form) accept a pasted image (Ctrl/⌘+V) and a dropped image file. Multiple-choice option rows (single-line fields) do
  not take images. Each image is stored by the media store and its reference
  `![](media:<hash>)` is inserted at the caret. Alt text is written in the source between the brackets.
- Each of those editors gets an "Insert image…" button that opens the system file dialog (PNG, JPEG, GIF, WebP) and
  inserts the chosen image into the field that last had focus, with focus going back to that field.
- Each editor gets a Preview toggle that draws its draft as the card will show it (formatting, maths, images), so it can
  be checked before saving.
- A non-image file, an image over 5 MB, or bytes the store refuses insert nothing and show a message saying why.
- Images are allowed in both questions and answers (human decision), so no field refuses them for being an answer.
- A card image whose reference changes no longer shows the previous image's "missing image" placeholder for a moment.
- A new IPC channel `media:pickImage` opens the dialog on the main side and stores the chosen file; in the e2e run the
  dialog is stubbed and picks the fixture image.
- The shortcuts help lists the image paste key; the keyboard-only e2e walkthrough gains a step that inserts an image
  and previews it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-authoring`: new requirements for adding images while writing or editing a card and for previewing the draft.
- `card-media`: the shown image follows a changed reference straight away (no stale placeholder).
- `keyboard-navigation`: the Write cards Tab order includes the new controls; image insertion and preview work from
  the keyboard, are listed in the shortcuts help and are covered by the keyboard-only walkthrough.

## Impact

- Renderer: `src/renderer/src/components/ImageInsert.tsx` (new), `screens/Author.tsx`, `screens/cardEdit/*`,
  `components/MediaImage.tsx`, `shortcuts.ts`, `styles.css` (own section).
- Main: `src/main/ipc.ts` (`media:pickImage`, `IpcHost.pickImageFile`), `src/main/index.ts`, `src/main/e2e/run.ts`.
- Shared: `src/shared/ipc.ts` (one channel), `src/shared/media.ts` (the unsupported-type message moves here so the
  renderer can show it; the main media service re-exports it).
- e2e: `e2e/run.mjs` (paste and preview checks, card page edit to Study, a walkthrough step, new screenshots).

## Assumptions

- Pasted, dropped and picked images are inserted with empty alt text (`![](media:<hash>)`); the writer types the alt
  text between the brackets. Several files dropped at once are inserted in order, separated by a space, and if any of
  them is refused none is inserted.
- The reference goes in at the field's caret as it is when the image has been stored, so text typed while an image is
  being added is kept and the reference lands where the writer's caret now is. The field stays editable meanwhile.
- Multiple-choice option rows are single-line fields and do not take images; only a multiple-choice card's Question
  does.
- A paste that carries files is treated as an image paste (its text, if any, is not pasted); a paste without files is
  ordinary text paste.
- The image controls sit after the card's text fields and before Tags on Write cards (after the reverse card checkbox
  for Free text, after the option rows for Multiple choice), and after the text fields on the card page forms.
- The cloze preview shows the passage with every gap filled in and none highlighted, plus the extra, so it stays
  independent of how gaps map to cards.
- No new keyboard shortcut is introduced (paste is the system's Ctrl/⌘+V); the help lists it for the writing fields.
- Images are stored when they are added, before the card is saved; the existing 24-hour orphan sweep grace covers
  images left in abandoned drafts.
