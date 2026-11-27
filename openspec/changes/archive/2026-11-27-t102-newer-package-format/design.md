# Design: read deck packages (.apkg) in the newer format

## Context

`readPackage` (src/main/import/package/) already reads older-format packages: its own bounded zip reader, the
collection streamed into a fresh temporary folder and read by a killable child process (structure check,
`quick_check`, `cell_size_check`, read-only connection, a time limit of 30 s + 0.2 s/MB capped at 5 min), media read
lazily by numeric index entry. See proposal.md for why the newer format is needed. In a newer package:

- `collection.anki21b` is a Zstandard stream of a schema-18 SQLite database. A placeholder `collection.anki2` is
  also present.
- `media` is a Zstandard stream of a protobuf `MediaEntries { repeated MediaEntry entries = 1 }`, with
  `MediaEntry { string name = 1; uint32 size = 2; bytes sha1 = 3; optional uint32 legacy_zip_filename = 255 }`. The
  zip entry of media file *i* is `"<i>"` (or its legacy zip name when given).
- Each media entry is a Zstandard stream of the file's bytes.
- `meta` is a plain protobuf `PackageMetadata { Version version = 1 }` (1, 2 older; 3 the newer format).

Zip entries in a newer package are usually stored (already compressed); the existing zip reader handles both.

## Goals / Non-Goals

**Goals:** identical `PackageContents` (apart from `format`) for identical content in either format; every
decompression bounded in output, memory and entry count; all existing collection checks and the time limit applied
to the decompressed collection; temporary files always removed.

**Non-Goals:** verifying zstd content checksums (the collection gets `quick_check`, media get SHA-1), zstd
dictionaries, schema versions other than 18, any planning, UI or IPC change.

## Decisions

### Bounded Zstandard decompression (`zstd.ts`)

`fzstd` (pure JS, MIT, already the kind of dependency the project uses for DEFLATE) has a streaming `Decompress`
that emits one block (at most 128 KB) at a time. It trusts the frame header, though: it allocates a window buffer of
the declared window size (for a single-segment frame, the declared content size), up to ~2 GB, before decoding
anything, and after **every** block it shifts the whole window (`copyWithin` over the window's length). Each block
therefore costs time in proportion to the window, however little it outputs: a 128 MB-window frame of 4-byte,
one-byte-output blocks costs ~12 ms per block, hours for a 16 MB media list. Even honest streams pay it, measured
through `BoundedZstd` for 64 MB of output in full 128 KB blocks: 233 ms at a 2 MB window, 412 ms at 8 MB, 1.1 s at
32 MB, 7.6 s at 128 MB.

So `BoundedZstd` puts a small frame scanner in front of fzstd. Every input chunk is scanned before fzstd sees it,
walking frame headers, block headers and skippable frames without decoding:

- **Window.** No back reference in a stream that stays within its output cap can reach further back than the cap,
  so every frame that isn't single-segment (whether or not it declares a content size) and whose window is larger
  than the cap has its window descriptor rewritten to the
  smallest power of two covering the cap before fzstd sees it. A media file listed at 10 bytes is decoded with a
  1 KB window whatever it declares. It is not refused: streaming encoders that don't know the input size declare
  their level's window (2 MB at the default level) even for tiny files. A window still over `MAX_ZSTD_WINDOW` (8 MB,
  what levels up to 19 use) is `unsupported`; a declared content size over the output cap is refused at once as
  over the cap. A block over the capped window (but within the declared one) would pass the cap: `too_large`.
- **Work budget.** Each frame is charged its window (fzstd allocates and zeroes it) and each block its window (the
  shift) plus its size (at least 64 KB, for the entropy tables a tiny compressed block can make fzstd build). Once
  the total passes `WORK_PER_BYTE` (128, twice the 64 a real stream's full blocks cost at the largest window) times
  the output so far, plus `WORK_ALLOWANCE` (32 windows, ~30 ms), the stream is refused as `unsupported` ("takes too
  long to unpack"). Total work is thus bounded by about 128 times the output cap plus a constant whatever the input
  looks like, and a stream that buys work without output (tiny blocks, tiny frames) is refused within the allowance.
- **Slices.** The scanner hands fzstd the input in slices of at most 64 windows of work (~8 ms); after each such
  slice it yields to the event loop with `setImmediate` and calls `checkAborted`. `decompressBounded` (media list,
  media files) also yields between its 64 KB input steps.
- **Structure.** A dictionary id, a reserved bit, a reserved block type or a block over the declared window's block
  maximum is `damaged`; skippable frames are dropped; at the end the input must stop exactly at a frame boundary
  after at least one frame, else `damaged` (cut short).

fzstd's output callback counts bytes and throws the caller's error the moment the cap is passed, so output beyond the
cap is never kept or written; any fzstd error is `damaged`. Memory is bounded by the window plus one slice.

Measured through `BoundedZstd` (16 KB pushes, as from the zip reader; longest event-loop gap in brackets): honest
1 GB at a 2 MB window 1.7 s [17 ms], at 8 MB 4.5 s [14 ms]; 1 GB of RLE blocks at 8 MB stopped at the 1 GB cap in
4.2 s [15 ms]; 4 million one-byte blocks at an 8 MB window refused in 21 ms [11 ms]; 1.6 million tiny 8 MB-window
frames refused in 179 ms [76 ms]; a 128 MB-window frame refused at once.

Alternatives: Node's `zlib` zstd support needs Node 22.15+, and Electron 33's Node is 20; a WASM zstd is far larger.
fzstd's one-shot `decompress` avoids the shift only when the frame declares its content size, and otherwise uses the
same per-block shift; with a caller-supplied buffer it doesn't report how much it produced, so it can't be bounded.
Patching fzstd to use a ring buffer would mean maintaining a fork.

### Where decompression runs: a worker thread with a time limit

The budget above only sees frames and blocks. fzstd 0.1.1 also runs each sequence's match copy to its full declared
length without checking it against the block's output buffer (writes past it are dropped), and bit reads past the
start of its input read as 0, so sequences need no input bits. One compressed block with the 9-byte body
`00 ff ff ff 54 00 00 34 01` (no literals, 98,303 sequences, RLE tables, match-length code 52) is about 6.4e9 loop
iterations inside one synchronous `push`; measured, an 18-byte stream blocked a thread for 177 s and was then accepted
as 1 KB of output. No accounting outside the decoder can see that, so the decoder is isolated:

- Every Zstandard decode (media list, collection, each `PackageMedia.read()`) runs in a worker thread
  (`zstdWorker.ts`, built as its own entry, out/main/zstdWorker.js) driven by `ZstdDecoder` (`zstdDecoder.ts`).
  `BoundedZstd` runs inside the worker, so the window cap, output cap and work budget still bound its memory and
  output; its heap is limited with `resourceLimits` (256 MB old generation). The main thread never runs fzstd.
- Each decode has a wall-clock limit from its output cap, `decodeTimeoutMs`: 5 s plus 1 s per 64 MB, at most 5 min
  (6 s for the media list, 21 s for a 1 GB collection). Past it the worker is terminated and the read refused as
  `unsupported` ("takes too long to unpack"). The read's `AbortSignal` terminates it at once (`cancelled`). A worker
  error or exit is `damaged`. Each decode settles exactly once, on whichever of message, error, exit, timeout or
  abort comes first, and a failed decode always terminates its worker.
- Input goes to the worker one chunk at a time (16 KB from the zip, 256 KB from memory), each acknowledged once
  decoded; output comes back in batches of up to 1 MB with their buffers transferred, each waiting for the main
  thread's credit after it has been written. Neither side queues more than one chunk or batch. The main thread
  checks the output cap again itself.
- One worker serves a whole package read: decodes run one at a time on it, it is terminated if the read fails, and
  otherwise it stops after 2 s idle (unref'd, so it never keeps the app running); a later media read starts a fresh
  one. Thousands of media files don't cost thousands of thread starts.
- Packaging: `new Worker(path)` loads out/main/zstdWorker.js and what it requires (a shared chunk, `fzstd`) from
  inside app.asar; Electron's worker threads support that (checked with a real Electron main process loading a worker
  and its relative require from an asar). The package tests pass against the built out/main/zstdWorker.js and
  out/main/collectionReader.js (`VR_ZSTD_WORKER`, `VR_COLLECTION_READER`).

A worker thread rather than the collection reader's child process: media files are decoded lazily, long after the
child has exited, and a worker starts in milliseconds with no Electron-as-Node fork. The child's time limit still
covers everything SQLite does with the decompressed collection.

Measured through `ZstdDecoder` (longest main event-loop gap in brackets): honest 1 GB at a 2 MB window 2.2 s
[11 ms], at 8 MB 4.7 s [10 ms]; 256 MB raw 3.1 s [23 ms]; 64 MB of literal blocks 0.7 s [8 ms]; a one-block sequence
bomb under the media list's cap stopped at its 6 s limit [14 ms]; 2,000 such blocks under the collection's cap stopped
at its 21 s limit [16 ms]; 4 million tiny 8 MB-window blocks refused by the budget in 123 ms [3 ms].

### Limits

- Collection: output cap is `maxUncompressedBytes` minus the sum of the media list's listed sizes (`too_large`, with
  the zip-level message). The time limit is `collectionTimeoutMs` of the **decompressed** size.
- Media list: output cap 16 MB (`MAX_MEDIA_LIST_BYTES`, as for the JSON list), more is `damaged`; more than
  `maxEntries` entries is `too_many_entries`; listed sizes over the uncompressed limit in total are `too_large`.
- Media file: output cap is its listed size; more or less is `damaged`, and so is a SHA-1 mismatch.

### Protobuf (`protobuf.ts`)

A minimal reader: varints (at most 10 bytes, values beyond 2^53 refused), length-delimited fields with bounds
checks, fixed32/fixed64 skipped, groups refused. It yields `(field, wireType, value)` and throws on any truncation;
callers map that to `damaged`. Used for `meta`, the media list (parent) and notetype/template/deck blobs (child).

### Collection reading (child)

The request gains `format: 'legacy' | 'newer'`. For `'newer'`, `readCollection` checks the tables `col`, `notetypes`,
`fields`, `templates`, `decks`, `config`, `notes`, `cards`, `revlog` with the same structure check (plain tables, no
hidden columns, no triggers), then `quick_check`, then requires `col.ver` 18 and applies the card limit, then reads:

- scheduler version from `config` key `schedVer` (JSON; missing means 1);
- note types from `notetypes` (`config` field 1 = kind: 0 standard, 1 cloze), field names from `fields` by `ord`,
  templates from `templates` by `ord` (`config` field 1 = question format, 2 = answer format). If a notetype's config
  doesn't decode, it is cloze when any note of that type has `{{c<n>::` in its first field;
- decks from `decks`: name with the 0x1f level separator turned into `::`, filtered when its `kind` blob holds field 2;
- notes, cards and review log with the same queries as the older format.

**Collation rewrite.** The schema-18 tables declare `COLLATE unicase` on name columns and index them. The app's
better-sqlite3 has no way to register that collation, and SQLite's `quick_check` needs every index's collation, so it
fails with "no such collation sequence" on every real package. Before the read-only connection is opened, the child
opens the temporary copy writable (`trusted_schema = OFF`, `writable_schema = ON`), rewrites `COLLATE unicase` to
`COLLATE NOCASE` in the schema text of `sqlite_master` rows that contain it, and closes it. Nothing else is written,
no package-defined SQL runs and `quick_check` never runs on that connection, so the reason the reading connection is
read-only (quick_check evaluating CHECK constraints) still holds; the step runs inside the child, under the same time
limit. `quick_check` doesn't compare index keys, so the different case folding doesn't matter, and no query reads by
name. Only the newer format does this; older collections are untouched.

Alternatives: skipping `quick_check` for tables with such indexes would drop a defence the task says to keep; byte
patching the file is fragile; deserialising into memory doubles memory for a 1 GB collection.

### Parent (`readPackage.ts`)

Choice order: `collection.anki21b`, then `collection.anki21`, then `collection.anki2`. `meta`, when present and
decoded, with a version above 3 is refused as `newer_format` ("a newer package format than this app can read"). For
the newer format the media list is decoded first (its sizes feed the collection cap), then the collection is
decompressed straight into `collection.db` in the temporary folder, checking for cancellation per chunk.
`PackageMedia.read()` extracts the zip entry, decompresses it with the listed size as cap and checks the SHA-1.

## Risks / Trade-offs

- [The writable pre-step on a hostile copy] → fixed SQL only, child process, time-limited, temporary copy, and the
  read-only checks run after it on whatever it left.
- [fzstd bugs on crafted input] → its errors become `damaged`; its allocations are bounded by the scanner's window
  and block checks; the collection's integrity is still checked by SQLite.
- [The work model misses a costly fzstd path] → it does (sequence bombs); the worker's time limit and terminate are
  the guarantee, the budget only refuses the floods it can see early.
- [Each hostile media file costs up to its time limit (5 s) in the worker] → it runs off the main thread, one decode
  at a time; `PackageMedia.read()` has no signal yet, so an import reading many such files is slow but never stuck,
  and the import can stop calling it.
- [Packages compressed with windows over 8 MB are refused] → only "ultra" levels and long-distance mode use them;
  the message says the package is compressed in a way that needs too much memory.
- [No zstd checksum check] → collection gets `quick_check`, media SHA-1; a flipped byte in a note's text would pass,
  as it would in an uncompressed SQLite file.
- [Test fixtures use a small in-test encoder (raw, RLE and literal-only compressed blocks)] → these are valid zstd
  frames; Huffman/FSE decoding paths are fzstd's own tested code.
