# Design

## Context

The previous change built `src/main/import/sources/`. `readSource` forks `sourceReader.js` with a 256 MB heap cap
and a time limit based on file size, and settles on the child's first reply. A format is a `SourceFormat`
(`extract(file, budget)`) plus one line in `registry.ts`. `extractSource` opens the file, checks its size, cleans
the sections and enforces the 20,000-character limit. `TextBudget` stops a format early once it has produced far
more text than that limit. See proposal.md for why PDF needs extra care.

## Goals / Non-Goals

**Goals:**
- Read the PDF text layer page by page in the existing child, and stop as soon as the budget is spent.
- Turn off every pdfjs feature that text extraction doesn't need, and give pdfjs no way to fetch anything.
- Keep the reader inside a memory cap that also covers buffers outside the JavaScript heap.

**Non-Goals:**
- OCR, reading annotations or form fields, XFA forms, opening a password-protected PDF, or any UI. T-119 owns the
  UI and picks up `.pdf` from `SOURCE_EXTENSIONS`.

## Decisions

- **pdfjs-dist 5.4.624, legacy build, devDependency bundled into the child.** externalizeDepsPlugin externalizes
  only `dependencies`, so a devDependency imported by `pdf.ts` is bundled. `pdf.ts` loads `pdf.mjs` and
  `pdf.worker.mjs` with dynamic `import()`, which Rollup emits as two chunks next to the entries
  (`out/main/pdf-*.js`, `pdf.worker-*.js`, about 3 MB). They are required only when the first PDF is read, so other
  formats and the main process never load them. We considered a runtime dependency, but electron-builder would then
  ship the whole package (38 MB: viewer, CMaps, fonts, WebAssembly, the modern build) plus its optional
  `@napi-rs/canvas` (33 MB native).
- **No worker.** Setting `globalThis.pdfjsWorker = { WorkerMessageHandler }` makes pdfjs run its parsing side in
  the same thread (its "fake worker"). Nothing is imported by URL and no thread is started.
- **Locked-down `getDocument` options.** `isEvalSupported: false`, `disableFontFace: true`,
  `useSystemFonts: false`, `useWasm: false`, `useWorkerFetch: false`, `isOffscreenCanvasSupported: false`,
  `isImageDecoderSupported: false`, `enableXfa: false` and `maxImageSize: 0`. Streaming, ranges and auto-fetch are
  off. The data is passed as bytes (no URL), and verbosity is errors only. The CMap, standard-font and WebAssembly
  loaders are replaced with one that always throws, and the canvas factory with one that throws. pdfjs never runs
  PDF JavaScript in its core; the scripting sandbox is a separate file that is never imported.
- **Process-wide guards in `sourceReader.ts`** run only in the child, so tests that call `extractSource`
  in-process are unaffected:
  - `--disallow-code-generation-from-strings` is passed in the fork's execArgv, so eval and `new Function` throw
    for everything the child runs.
  - `fetch`, `WebSocket`, `EventSource` and `XMLHttpRequest` are deleted from globalThis.
  - `Module._load` refuses `@napi-rs/canvas` (and `canvas`). Without that, development and test runs would load the
    native module while the packaged app (which doesn't ship it) would not. pdfjs builds one `DOMMatrix` when it
    loads, so `pdf.ts` provides an inert class when none exists. Text extraction never uses it.
  - The **memory guard** is a small `eval: true` worker thread that polls `process.memoryUsage.rss()` every 25 ms.
    Past `SOURCE_READER_MEMORY_MB` (1024) it writes a marker line to fd 2 synchronously and SIGKILLs the process.
    `readSource` maps that marker to `too_large`, naming 1024 MB. It has to be a thread: pdfjs decodes a page's
    content stream in microtasks without ever yielding to the event loop, so a timer on the main thread would never
    run, and decoded streams are ArrayBuffers that the heap cap doesn't count.
- **Page loop.** Pages are read one at a time with `streamTextContent`. Each item's `str` and each end of line go
  through `budget.add`, so a too-long page throws in the middle of the page. The reader is then cancelled, the
  document destroyed and the error returned. The page text is items joined, with `\n` at each `hasEOL`. Sections are
  labelled by page number. `extractSource` drops empty ones as for other formats. If no page has text, the PDF
  error "no selectable text" is thrown. It also replaces the generic no-text error raised by the budget's
  whitespace guard.
- **Errors.** `PasswordException` gives `unsupported` with the password message. An array-allocation `RangeError`
  gives `too_large`. Anything else from pdfjs (invalid PDF, broken page tree, stack overflow from deep nesting)
  gives `damaged`. A `SourceError` (from the budget) passes through.
- **TextBudget.** `add(text)` now returns what to keep. For a run of only whitespace it keeps the first character,
  and counts only that toward the 8,000,000 total. Past the total, it throws `no_text` if nothing but whitespace was
  counted, else `too_long`. `takeText`, the .docx tab/break/no-break-hyphen elements and .pptx `a:br` go through it.
- **.docx headings** are a stack with one flag per open paragraph. A text box's paragraph pushes its own flag. When
  the box closes, the outer paragraph carries on with its own flag.

## Risks / Trade-offs

- [Known limit: pdfjs finds each page by walking the page tree, and walks a flat kids list from the start for every
  page] → Reading a flat list is quadratic in its page count. A PDF with more than about 8,000 pages in one flat
  list (5,000 take about 3 s; the time limit for such a file is about 11 s) is refused as taking too long, at the
  time limit, and a test shows a 30,000-page flat list being stopped there. Real writers produce balanced trees, and
  a 50,000-page balanced tree is read in full in about 5 s. This is accepted rather than worked around: pdfjs exposes
  no linear way to walk the pages.
- [Memory polling has gaps: in 25 ms a fast decoder can grow by tens of MB beyond the cap] → The cap leaves ample
  headroom below typical machine memory, and the 4 GB bomb test stops at about 1 GB within about 5 s.
- [`Module._load` is a Node internal] → It is used only in the child, and only to deny one package. If it ever
  stopped working, the canvas would just load in development (it isn't shipped). The inert `DOMMatrix` keeps the
  packaged build working either way.
- [The pdfjs legacy build embeds core-js 3.47.0 (MIT), and pdfjs-dist ships no notice for it] → The notices
  script has an `EMBEDDED` list. core-js gets its own notice, with the licence text from the core-js@3.47.0 package,
  marked as embedded in pdfjs-dist. The check reads the version core-js records in `pdf.mjs`, so a pdfjs-dist upgrade
  that changes it fails `licenses:check` until the entry is updated.
- [A huge single text run, or a hugely complex PDF, can fill the 256 MB heap] → For a .pdf, that refusal says the PDF
  has too much text or is too complex to read, rather than only naming a memory size.
- [A chunk that is only loaded lazily could be missing from the build without anything failing until a PDF is
  read] → `check-main-build.mjs` checks that every relative require in out/main resolves to a file inside out/main.
- [App size] → app.asar grows by about 3.06 MB (the two chunks). No node_modules are added.

## Migration Plan

None: no stored data changes.
