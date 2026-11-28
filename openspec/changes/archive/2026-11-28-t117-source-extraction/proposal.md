# Proposal

## Why

R-043 lets users write cards from a file of their own notes (.pdf, .docx, .pptx, .txt, .md). Before any screen can
offer that, the app needs a safe way to turn such a file into plain text: the file is untrusted, so it must be read
within fixed limits, off the main process, in a reader that can be stopped, and without the file ever being copied
or kept. This change adds that reader for the four formats that need no new dependency (.txt, .md, .docx, .pptx);
the PDF reader (T-118) and the Write cards screen (T-119) build on it.

## What Changes

- New main-process module `src/main/import/sources/` with `readSource(path, { signal })`, resolving to the file's
  kind, its text split into labelled sections and its character count.
- The read runs in a forked child process built as its own entry (`sourceReader.js`), with a time limit derived from
  the file's size. The child is killed when the time limit passes or the read is cancelled.
- Limits stated to the user (R-043): a file over 20 MB is refused before it is read; a file with more than 20,000
  characters of extracted text is refused; there is no page limit and no OCR. Every refusal names the limit it hit.
- .txt and .md: UTF-8, or UTF-16 by byte-order mark; invalid text and binary files are refused; .md is split at its
  headings.
- .docx: paragraph text of the main document, split at headings. .pptx: slide text in slide order, one section per
  slide labelled "Slide N"; speaker notes and pictures are not read.
- Zip formats go through the existing bounded zip reader (entry count, declared uncompressed size, unsafe names,
  output never past the declared size). XML is read by a small linear scanner that refuses document type
  declarations and expands only the predefined and numeric character references.
- The file is read in place: never copied, no temporary files, nothing stored.
- The build guard (`scripts/check-main-build.mjs`) checks for the new child script; vitest bundles it for tests.

## Capabilities

### New Capabilities

- `card-sources`: reading a user's own file into plain text sections for writing cards, within stated limits and
  safely for untrusted files.

### Modified Capabilities

None.

## Impact

- New code in `src/main/import/sources/**`; a new entry in `electron.vite.config.ts`; a new test bundle in
  `src/main/testing/buildCollectionReader.ts` and `vitest.config.ts`; `scripts/check-main-build.mjs` lists
  `sourceReader.js`.
- The e2e run reads a three-slide presentation through the built `sourceReader.js` via a new e2e probe method
  (`src/main/e2e/run.ts`, `e2e/run.mjs`). This exercises the packaged child and is what makes the main bundle name
  `sourceReader.js`, which the build guard requires, until T-119 calls `readSource` from IPC.
- No new dependency (fflate and the zip reader are reused), no IPC channel, no UI, no database change.

## Assumptions

- R-043's 20 MB is applied as 20 MiB (20 × 1024 × 1024 bytes), the unit the deck package limits already use. The
  task's acceptance text mentions "a file over 50 MB"; such a file is refused by the 20 MB limit, which is the human
  decision, so the spec states 20 MB and the tests cover both sizes.
- "Characters" are Unicode code points of the returned section text (after line endings are normalised and blank
  edges trimmed). Section labels that only name a place ("Slide 2", "Whole file") are not counted; headings are part
  of their section's text, so they are counted once.
- A zip-format file whose parts together declare more than 200 MB uncompressed, that has more than 10,000 parts, or
  whose document or slide part declares more than 32 MB is refused as too large before anything is inflated. These
  are internal safety limits, named in the message, not limits stated next to the button.
- The reader process's V8 heap is capped at 256 MB; running out of it is refused as too large, with a message naming
  the memory limit.
- A file of only whitespace (byte-order marks included) is refused as having no text. Byte-order marks are removed
  anywhere in the text.
- The time limit is 10 seconds plus 1 second per MB of file, at most 60 seconds (30 seconds for a 20 MB file).
- A .txt or .md file without a byte-order mark must be UTF-8; UTF-16 without a BOM, legacy code pages and invalid
  UTF-8 are refused with a message saying to save it as UTF-8. A file is treated as binary if it holds a NUL
  character or more than 1% other control characters.
- .md headings are ATX headings (`#` to `######`) outside fenced code blocks; underlined (setext) headings are not
  split on. .docx headings are paragraphs whose style is a Title or Heading style, or that carry an outline level.
- Text before the first heading is labelled "Before the first heading"; a file with no headings is one section
  labelled "Whole file". Sections with no text are dropped; a file with no text at all is refused as having no text.
- Hidden slides are read like any other; slides with no text are left out but keep their number in later labels. A
  slide listed twice is read once, and distinct slides are numbered consecutively.
- Text boxes are read once (the fallback copy kept for older readers is skipped).
- A main-side function only; the IPC channel and the Write cards screen are T-119's.
