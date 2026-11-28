# Design

## Context

Deck packages are already read safely by `src/main/import/package/`: `readCollectionInChild.ts` forks
`collectionReader.ts` (its own electron-vite entry) under Electron-as-Node with a size-derived timeout, kills it on
timeout or abort and settles only on the child's `close`; `zip.ts` reads the central directory itself, checks entry
count and declared sizes before inflating, and stops an entry that yields more than it declares. Vitest bundles the
child with vite in `src/main/testing/buildCollectionReader.ts`, and `scripts/check-main-build.mjs` checks that every
script found by `join(__dirname, …)` lands directly in `out/main`.

## Goals / Non-Goals

**Goals:**
- One main-side call, `readSource(path, { signal })`, that T-119 can put behind IPC unchanged.
- A format registry so T-118 adds PDF by adding one module and one registry line, in the same child.
- Every limit checked before the work it bounds; every refusal a `SourceError` with a code and a user-facing message.

**Non-Goals:**
- PDF (T-118), IPC and UI (T-119), OCR, legacy .doc/.ppt, .odt, setext Markdown headings.

## Decisions

- **Layout** (`src/main/import/sources/`): `types.ts` (result, `SourceError`, codes, messages), `limits.ts`
  (R-043 limits, zip limits, `sourceTimeoutMs`), `format.ts` (the `SourceFormat` interface, `TextBudget`, section helpers), `registry.ts` (extension → format), `text.ts`
  (.txt/.md), `xml.ts` (linear scanner), `ooxml.ts` (bounded zip access mapped to `SourceError`), `docx.ts`,
  `pptx.ts`, `extract.ts` (`extractSource`: open, size check, dispatch, char limit; runs in the child),
  `sourceReader.ts` (child entry), `readSource.ts` (parent side), `index.ts`.
- **Format plug-in**: a format is `{ kind, extensions, extract(file, budget) }` where `file` gives the path, size
  and a bounded `readAll()` from the handle `extractSource` opened, and `budget` counts characters. `extractSource` owns the limits common to all
  formats, so a new format only turns bytes into sections. Alternative (a switch in the child) was rejected: T-118 and
  this task would both edit it.
- **Checks in both processes**: the parent stats the file (regular file, ≤ 20 MB) and checks the extension before
  forking, so oversized or unsupported files never start a child, and derives the timeout from the size. The child
  re-checks the size on its open handle (the file can change between the two).
- **Character limit**: `extract` functions pass text through a `TextBudget`. It counts non-whitespace characters
  and stops a hostile file once it has produced four times the limit, and bounds all kept text (whitespace included)
  at 8 million code units; the exact count is taken on the final cleaned sections, so text that shrinks when cleaned
  is never refused early and a whitespace-only file ends as `no_text`. For XML, a run is checked on its length as
  written before it is decoded (decoding shrinks text at most tenfold), so a small archive holding one huge run of
  entities is refused without decoding it; a blank run too long to keep becomes one space.
- **XML**: a single forward pass that hands text over undecoded (`XmlTextRun`): only text inside a collected
  element (`w:t`, `a:t`) is ever decoded. It uses `indexOf` for tag ends, comments, CDATA and processing instructions; attribute
  values are scanned with quote awareness. Any `<!` other than a comment or CDATA (DOCTYPE, ENTITY) is refused. Only
  `&lt; &gt; &amp; &quot; &apos;` and numeric references are decoded, with one regular expression over the text
  (linear); others stay literal. No element stack is kept, only a counter for skipped `mc:Fallback` content, so
  nesting depth costs nothing. Rejected: adding an XML library (new dependency, and most expand entities by default).
- **Zip**: reuse `readDirectory`/`readEntry` from `zip.ts` with source limits (10,000 entries, 200 MB declared) and
  a 32 MB cap on any part read; their `PackageError`s (worded for deck packages) are mapped to `SourceError`s worded
  for the document type.
- **pptx order**: `ppt/presentation.xml`'s `p:sldIdLst` relationship ids resolved through
  `ppt/_rels/presentation.xml.rels`; notes slides are never opened. **docx main part**: the `officeDocument`
  relationship in `_rels/.rels`, falling back to `word/document.xml`.
- **Child**: forked like the collection reader (Electron binary, `ELECTRON_RUN_AS_NODE=1`, advanced serialization,
  stdout ignored) with `--max-old-space-size=256`; `VR_SOURCE_READER` overrides the script and `VR_SOURCE_READER_EXEC`
  the binary for tests. Errors cross as `{ code, message, detail }`. The parent settles on the first message and kills
  the reader, so a reader that misbehaves after answering can't hold the result. Timeout → `timeout` and abort →
  `cancelled`, both settled once the killed reader has closed; running out of heap (seen on its stderr, which is
  passed on) → `too_large`; any other exit or a bad reply → `failed`. One module-level set of live readers with a
  single process 'exit' listener kills them if the app exits, so concurrent reads add no listeners.

## Risks / Trade-offs

- [Prefix-based OOXML element names (`w:`, `a:`, `p:`) miss files that bind the namespaces to other prefixes] →
  every common writer uses these prefixes; such a file reads as having no text, a clear refusal rather than wrong text.
- [Heading detection by style id misses localised custom style ids] → outline level is also used; a miss only means
  fewer sections, never lost text.
- [20 MB files of dense text are refused by the character limit] → that is R-043's decision; the message says so.
