# Proposal

## Why

R-043 lets users write cards from a file of their own notes. The source reader (T-117) can turn a .txt, .md, .docx or
.pptx file into labelled text sections safely, but nothing in the app offers it yet: the only way into From notes is
pasting. This change adds "From file…" to Write cards' From notes view, so a user can pick a file, choose which of
its sections to use and generate drafts from them as they do from pasted notes.

## What Changes

- From notes gets a "From file…" button below the Notes box, with the accepted types and limits stated beside it:
  "PDF, Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text."
  The type list is built from the formats the reader supports, so it leaves PDF out until the PDF reader lands.
- The file is chosen in the system's open dialog, shown by the main process; the renderer never sends a path. The
  main process reads the file with the source reader and returns its name, kind and sections. A read can be
  cancelled from the view while it runs.
- A picked file's sections are listed with a checkbox each, a "Select all" checkbox and a running count of the
  selected characters against the 20,000 limit. "Use selected" puts the selected sections' text in the Notes box,
  where it stays editable; Generate and the draft review work as today. Over the limit, Use selected is disabled and
  the count says so.
- A refused file (too large, too much text, unreadable, …) shows its refusal inline and leaves the Notes box as it
  was. Only the refusal's message is shown, never what caused it.
- Everything is keyboard-driven: focus moves to the first section after a pick, back to From file… after an error,
  a cancel or a cancelled dialog, and to the Notes box after Use selected; each of these is announced.
- Generate disables itself while it runs, which dropped keyboard focus on the page body; when it finishes focus now
  goes to the first new draft's Question, or back to Generate when it failed (needed for the keyboard walkthrough).
- The file's text lives only in the view's memory; nothing about the file is stored, and cards keep no file name,
  path or text.
- e2e: the dialog is stubbed (a three-section .md, a file over 20 MB, a file with too much text, or a cancel), the
  keyboard walkthrough picks the .md, selects sections and generates drafts, and the old direct `readSlides` probe
  (and its test-fixtures import in the main bundle) is replaced by this check through the real IPC path. The e2e
  generator stub answers draft-card requests with drafts made from the notes, so the walkthrough sees drafts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-sources`: choosing a source file through the system dialog (no path from the renderer), cancelling a read,
  and showing only a refusal's message.
- `card-authoring`: From file… in From notes, the stated limits, the section list with its count and Use selected,
  and inline refusals that leave the notes unchanged.
- `keyboard-navigation`: focus and announcements after pick, read, error, cancel and Use selected; focus after
  Generate; From file… and the section list in the From notes Tab order.

## Impact

- `src/shared/ipc.ts`: channels `sources:formats`, `sources:open`, `sources:cancel` (no arguments).
- `src/shared/sources.ts` (new): the shared result types and the limits sentence built from the supported extensions.
- `src/main/ipc.ts`: `IpcHost.pickSourceFile`, the desktop dialog filtered to the supported extensions, and the
  handlers; `src/main/index.ts` wires the e2e stub.
- `src/renderer/src/components/NotesDrafts.tsx` and new `SourceSections.tsx` (+ tests). `Author.tsx` is unchanged.
- `src/main/e2e/run.ts`, `stubs.ts`, `e2e.test.ts` and `e2e/run.mjs`.
- No new dependency, no migration, no model call beyond the Generate the user presses.

## Assumptions

- **Use selected replaces the Notes box text** rather than adding to it, so the count shown is exactly what goes into
  the run (coordinator decision). When the box held text, Undo is offered right after Notes and restores it exactly,
  until Notes is edited, Generate runs or another file is picked; the drafts' Undo after Discard all is kept. Picking a
  file alone never changes the box.
- **Sections are joined with a blank line**, in file order, and the count is the length of that joined text as the
  Notes box measures it, so text that fits the count always fits Generate's 20,000-character limit.
- **After Use selected the section list closes** and the file's text is dropped; picking the file again re-reads it.
  Starting a new pick (so also a cancelled dialog or Cancel) drops an earlier file's list too.
- **The file's name is shown** above its sections (from the main process, never a path); it is not stored, and the
  status left after Use selected doesn't name it.
- **A newer pick cancels an older read still running**, and leaving From notes does not cancel (the view stays
  mounted, as drafts do); closing Write cards does.
- **"Select all" is a checkbox** that is checked when every section is, mixed when some are, and ticks or clears all.
- **No section is ticked after a pick**, so the user opts in to what goes into the run.
