# Design

## Context

T-117 added `readSource(path, { signal })` in `src/main/import/sources`: it checks type and size, then reads in a
killable child and settles on the child's first answer (the child may still be exiting). `SOURCE_EXTENSIONS` lists
what can be read; T-118 adds `.pdf` there. Main already has dialog-backed channels that never take a path from the
renderer (`media:pickImage`, `packageImport:open`) through the `IpcHost` seam, which e2e replaces with stubs.
From notes is `NotesDrafts.tsx`, mounted (hidden when not shown) inside Write cards.

## Goals / Non-Goals

**Goals:** a pick-and-read flow with no path from the renderer; cancel from the UI; only a refusal's message shown;
a section chooser that keeps the run under 20,000 characters; keyboard focus and announcements throughout.

**Non-Goals:** PDF reading (T-118); storing or remembering anything about the file; changing generation.

## Decisions

- **Three channels, no arguments.** `sources:formats` returns `{ extensions, maxBytes, maxCharacters }` from main's
  constants, so the renderer never duplicates the list and the stated types follow `SOURCE_EXTENSIONS` (PDF appears
  when T-118 lands). `sources:open` asks `IpcHost.pickSourceFile` for a path, reads it and returns
  `{ name, kind, sections, characters }` or `null` on a cancelled dialog. `sources:cancel` aborts the read in
  progress. Alternative considered: hard-coding the list in `src/shared` — rejected, T-118 would have to edit two lists.
- **One AbortController per handler set.** `sources:open` aborts any older one and makes its own before showing the
  dialog, so a cancel during the dialog is seen once it closes (then refused as `cancelled` without reading), like
  the package import's ticket. The renderer also numbers its runs and ignores stale answers, because `readSource`
  settles before its child has exited and a cancel's rejection may race a reply.
- **Errors re-thrown bare.** A `SourceError` is re-thrown as a new `SourceError(code, message)` with no cause; any
  other error is logged in main and replaced by `failed` / "This file can’t be read." (a missing reader script names
  a path). `toIpcError` already sends only message and code; this makes it explicit and tested.
- **The limits sentence is built in `src/shared/sources.ts`** from the extensions: a fixed display order
  (.pdf PDF, .docx Word, .pptx slides, .txt text, .md Markdown), unknown extensions shown as themselves, joined with
  commas and "or".
- **Counting.** The run limit is checked by `NotesDrafts` with `notes.trim().length` (UTF-16 units). The selection
  count uses the same measure on the joined text, so anything Use selected allows is accepted by Generate. The per
  section count shown is the section's text length on the same measure.
- **`SourceSections` is a presentational component** (list, Select all, count, Use selected) owned by `NotesDrafts`,
  which holds the read state, focus and announcements. Author.tsx is untouched (parallel tasks edit it).
- **Focus** follows the existing NotesDrafts rule: move only when nothing in particular is focused or focus is still
  on the control that started the action. Announcements use a visually hidden polite live region in the view; the
  inline error is `role="alert"`.
- **e2e.** `E2eRun.pickSourceFile` writes the requested file into the throwaway user-data folder (a three-section
  .md, a sparse 21 MB .md, a .md of 20,001 characters) or answers `null`, chosen by `nextSourcePick(kind)` on the
  probe. The `readSlides` probe and its `testing/fixtures` import go; the walkthrough's from-file steps exercise the
  built reader through the real IPC path. `StubLlm` answers the draft-cards prompt (recognised by its system prompt)
  with one free-text draft per notes paragraph, so the walkthrough sees drafts; every other prompt still fails.

## Risks / Trade-offs

- [Use selected replaces typed notes] → Undo restores the earlier text exactly until Notes is edited, Generate runs or
  another file is picked; it is kept apart from the drafts' Undo so neither clears the other.
- [Native dialog is modal, so Cancel can't be pressed while it shows] → cancel-during-dialog is still handled for
  the e2e stub and for platforms where the dialog is not modal.
- [StubLlm now answers one prompt] → only in e2e runs, keyed on the exact notes system prompt; tests cover both paths.
