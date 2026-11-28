# Proposal

## Why

R-043 lets users write cards from their own files, and PDF is the most common format for lecture notes and
papers. The source reader from the previous change reads .txt, .md, .docx and .pptx in a capped child process that
can be killed. PDF needs its own parser, and a PDF parser is large, complex code that reads hostile input. So it
has to run in that child, with as many of its features turned off as possible, and nothing it does may reach the
network, the disk or memory outside the reader's caps.

## What Changes

- .pdf files are read: the text layer of each page, in page order, one section per page labelled "Page N" (pages
  with no text are left out, and the numbering keeps its gaps). There is no page limit. The 20 MB file limit and the
  20,000-character text limit still apply, and pages stop being read once the text budget is spent.
- Only the PDF's own text layer is read, with no OCR. A PDF without one (a scanned PDF) is refused with "This PDF
  has no selectable text (scanned pages aren't supported)". A PDF that needs a password to open is refused with a
  readable message. A file that isn't a valid PDF is refused as damaged.
- The parser is pdfjs-dist's legacy Node build, bundled into the source reader child only. It runs with no worker,
  no eval (code generation from strings is turned off for the whole child process), no font loading, no system
  fonts, no WebAssembly, no image decoding, and resource loaders that refuse every fetch. The child also drops its
  network globals and refuses to load a native canvas module.
- The reader's memory is now capped as a whole as well as by its JavaScript heap. A thread in the child watches
  the process's resident memory and stops the process past 1024 MB, so a decompression bomb that grows buffers
  outside the heap is refused as too large.
- Fixes carried over from the previous change's review:
  - A .docx or .pptx made only of whitespace is now "no text" rather than "too long".
  - Tabs and line breaks (.docx `w:tab`, `w:br`, `w:cr`, `w:noBreakHyphen`; .pptx `a:br`) now count toward the
    text budget.
  - A .docx heading paragraph that holds a text box before its own text keeps its heading.
  - A build config comment is reflowed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-sources`: .pdf joins the supported types. Adds new requirements for reading PDFs and for hostile PDFs. The
  source reader's memory cap now covers all of its memory. Whitespace-only documents are "no text". A .docx heading
  that holds a text box keeps its heading.

## Impact

- New `src/main/import/sources/pdf.ts` plus one registry line. Also changes `format.ts` (`TextBudget`), `docx.ts`,
  `pptx.ts`, `sourceReader.ts` (lock-down and memory guard), `readSource.ts` (the child's flags and the memory
  refusal) and `limits.ts`. Test fixtures that build PDFs in code go in `testing/pdf.ts`.
- New devDependency: `pdfjs-dist` 5.4.624 (Apache-2.0), pinned exactly. It is bundled into the source reader by
  Vite as two chunks loaded only when a PDF is read, so the packaged app ships no copy of the package. Its optional
  native `@napi-rs/canvas` is neither loaded nor shipped. `scripts/third-party-notices.mjs` lists pdfjs-dist as
  bundled, skips the canvas module and the stream polyfill, and gives the core-js code embedded in pdfjs its own
  notice. `THIRD_PARTY_NOTICES.md` is regenerated.
- `src/main/testing/buildCollectionReader.ts` bundles pdfjs-dist into the test reader the same way.
- There is no UI change, and T-119 picks .pdf up from `SOURCE_EXTENSIONS`. There is no IPC or database change.

## Assumptions

- pdfjs-dist is pinned to 5.4.624, the last release whose engine range includes the Node 20.18 inside Electron 33.
  Releases from 5.5 on need Node 20.19 or later.
- "Encrypted PDF gets a readable error" is read as "a PDF that needs a password to open". A PDF that is encrypted
  only to restrict printing or copying (an empty user password) opens without a password and is read. Refusing it
  would turn away many ordinary published PDFs, and its text is what the user already sees.
- Text drawn outside the page's visible area is not part of the text layer and is not read. pdfjs leaves it out,
  and for a hidden-text trick that is the right answer.
- A PDF whose pages are all one flat list under the root is parsed in time that grows with the square of its page
  count. More than about 8,000 pages in one flat list therefore run out of time and are refused at the time
  limit. That is still a refusal within the limit. A balanced page tree (what PDF writers produce) with 50,000 pages
  is read in full within its limit.
- The whole-memory cap is 1024 MB of resident memory, four times the 256 MB heap cap. That leaves room for the
  parser, the file's bytes and its decoded streams for any legitimate file within the limits, and its refusal names
  the 1024 MB limit.
- The "whitespace-only is too long" fix keeps a run of only whitespace as its first character, counted toward the
  total. A file that passes the total guard having held only whitespace is "no text". Tabs and breaks count one
  character each. So whitespace stays bounded in memory, and a document of only whitespace is never "too long".
