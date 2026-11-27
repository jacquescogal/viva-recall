# Design: deck package reader (older format)

## Context

A deck package (.apkg) is a zip archive holding a SQLite collection, a JSON media list and media files named by
index (`0`, `1`, ...). The package comes from outside the app, so its archive, its collection and its names are all
untrusted. This task only reads; the newer collection format, the import preview/planning and the import itself are
later tasks that consume `PackageContents`.

## Goals / Non-Goals

**Goals:** bounded, safe unpacking; a typed, documented result; lazy media; temporary files always cleaned up;
readable errors suitable for showing to the user.

**Non-Goals:** the newer collection format, IPC/UI, writing to the study database, converting note markup, media
type checks (the media service owns those).

## Decisions

### Own central-directory reader, fflate's streaming `Inflate` for DEFLATE

`fflate.unzipSync` inflates whole entries in memory and trusts the sizes it is given, so it can't stop part-way
through a zip bomb. Instead `zip.ts` reads the end-of-central-directory record and the central directory from the file
with positional reads, checks the entry count and the declared total size against the limits **before** inflating
anything, then inflates a single entry on demand by reading its compressed bytes in 16 KB chunks into
`fflate.Inflate`. Output is counted in the data callback; the moment an entry exceeds its declared size the read
stops and a `PackageError('damaged')` is thrown, so at most one chunk's output (bounded by DEFLATE's ratio) ever
exists beyond the declared size and it is never kept or written. Because the declared total is capped and each entry
is capped at its declared size, everything ever extracted is within the uncompressed limit. Each entry's CRC-32
(Node's `zlib.crc32`) is checked at the end.

The package file is not read into memory whole: the reader keeps only the parsed directory and reopens the file for
each lazy media read.

Alternatives: Node's `zlib.inflateRawSync` with `maxOutputLength` would also bound output, but the task asks for
fflate and the streaming approach also bounds memory for the collection, which is streamed straight to the temp file.

### Entry names

An entry name is "unsafe" if it is empty, starts with `/`, contains `\`, a NUL, a drive prefix (`C:`) or a `..`
segment. Unsafe entries are dropped from the directory, so nothing can reach them. Duplicate names are refused as
damaged, since which copy is "the" entry would be ambiguous. Entries are never extracted to disk by name: only the
collection is written, under a fixed name in a fresh `mkdtemp` folder.

### Collection

Choice order: the later older-format collection file, else (if the newer-format collection file is present) refuse
as the newer format, else the original collection file, else refuse as no collection. The exact entry names are
constants in `readPackage.ts`. The collection is streamed into `<tmpdir>/vr-package-XXXX/collection.db`, read in a
separate process (below) that opens it with better-sqlite3 `{ readonly: true, fileMustExist: true }` and
`trusted_schema = OFF`, and the folder removed in a `finally`.

`trusted_schema = OFF` does not stop views from running, and SQLite runs a view's query (even an endless recursive
one) whenever it is read. So before reading any row, `sqlite_master` is checked: `col`, `notes`, `cards` and `revlog`
must each be a plain `table` (not a view or virtual table), `PRAGMA table_xinfo` must show no hidden (generated)
columns on them, and there must be no triggers (they can't fire on a read-only SELECT, but refusing them is cheap).
Anything else is refused as damaged. These checks read only schema metadata, so they finish quickly whatever the
package holds. The media list is capped at 16 MB before it is read and parsed.

A plain table can still hang a scan if its b-tree is corrupt: interior pages whose child pointers all name the same
page make a scan revisit that subtree once per pointer at each level (510³ leaf visits for three levels) without any
page repeating on one path, so SQLite's own depth guard never fires. So the collection is opened with
`cell_size_check = ON`, and after the structure checks `PRAGMA quick_check` must return a single `ok`, else the package
is refused as damaged. `quick_check` visits each page once, so its cost grows only with the file size; it rejects such
a file in about a millisecond.

These checks are defence in depth, not what guarantees termination: they can only run once SQLite has loaded the
schema, and the schema table can be corrupted the same way. A schema b-tree fanned out on page 1 stalls the schema load
inside the first `prepare` (the structure check's `sqlite_master` query), before any check runs; review reproduced a
1.7 MB file that didn't return in 20 s. What guarantees that a read ends is the child-process time limit below.

Then `col.ver` must be 11, and the card count is checked with `COUNT(*)` before any rows are read.

**Cost.** `quick_check` measured about 350 ms on a 506 MB database (one table plus an index, warm cache), so a
collection near the 1 GB limit should take around a second or two, more on a cold disk.

### Collection read in a child process with a hard time limit

The collection read (`collection.ts`) runs in a child process (`collectionReader.ts`), forked by
`readCollectionInChild.ts` with `child_process.fork` on `process.execPath` and `ELECTRON_RUN_AS_NODE=1`, so
better-sqlite3's Electron build loads. A `worker_threads` Worker is not enough: `terminate()` can't interrupt a native
`sqlite3_step`. Electron's `utilityProcess` would need a running app, so it couldn't run under vitest.

- The parent copies the collection to the temporary folder, forks the child and sends it the file path and card limit.
  The child opens the copy read-only, runs the structure check, `quick_check` and `cell_size_check` (in that order,
  stated at the top of its read) and the reads, and sends the collection data back as plain data (`advanced`
  serialization). Media readers stay in the parent.
- The time limit is 30 s plus 0.2 s per MB of collection, at most 5 minutes (about 4 minutes at the 1 GB limit). On
  timeout, a failed spawn or an exit without an answer the child is killed with `SIGKILL`, and the call settles on
  the child's `close` event; then the folder is removed and the package refused as `damaged`. `close` is used rather
  than `exit` because a failed spawn (`ENOENT`, `EAGAIN`, `EMFILE`) emits `error` and `close` but never `exit`, and
  because `close` comes after the IPC channel has closed, so the reply has always arrived by then. The parent also
  kills a running reader if the app exits, since a reader stuck in SQLite can't notice its parent going.
- Cancelling: `readPackage` takes an optional `AbortSignal`. It is checked before the read starts and before each
  chunk of the copy; aborting while the child runs kills it. Each case rejects with `PackageError('cancelled')` and
  removes the temporary folder.
- The fork depends on Electron's `RunAsNode` fuse. Hardening the app with fuses that turn `RunAsNode` off would break
  the read; the fork call says so.
- Build: `collectionReader.ts` is a second rollup input of the electron-vite main build, so it lands next to the main
  bundle as `out/main/collectionReader.js` (inside `app.asar` when packaged; `fork` runs scripts from the archive and
  better-sqlite3 is already `asarUnpack`ed). Under vitest a global setup bundles it with Vite into
  `node_modules/.cache/viva-recall-test/`, and `VR_COLLECTION_READER` points the parent at it.
  `VR_COLLECTION_READER_EXEC` overrides the binary the child runs on, so a test can make the spawn itself fail.
- Cost: one process start (around 100 ms) and one structured copy of the rows, bounded by the 50,000-card limit.

### File-system failures and temporary folders

A temporary folder that can't be made, a failed write while copying (a full disk) and a package file that can't be
reopened for a media read are `PackageError('io')`, not damage. Removing the temporary folder uses `maxRetries` and only
logs a failure, so it never replaces the read's result or error. Each `readPackage` first removes `vr-package-*`
folders in its temporary folder last changed more than a day ago, which a crash could leave behind. Any other error is
not the package's (a missing reader script from a broken build, say) and passes through unchanged rather than being
shown to the user as a damaged package.

### `PackageContents`

Defined in `types.ts` with doc comments per field, plain data plus `media[].read()` closures. Ids stay JavaScript
numbers (all are millisecond timestamps, well inside the safe-integer range); a row with an unsafe integer is refused
as damaged. Raw numeric codes (`queue`, `type`, `ease`) are kept with documented meanings rather than mapped, so later
tasks decide policy (for example, how to treat buried cards).

### Errors

`PackageError extends Error` with a `code` (`not_zip`, `too_large`, `too_many_entries`, `too_many_cards`,
`no_collection`, `newer_format`, `unsupported`, `damaged`, `io`) and a `message` written for the user, which names the
"deck package (.apkg)" and never another app.

## Risks / Trade-offs

- [A collection in WAL mode can't be opened read-only without its side files] → exports use the rollback journal;
  if it happens the open error is reported as a damaged package.
- [Lazy readers reopen the file, which may have changed since] → each read is still bounded by the declared size and
  checked by CRC, so a changed file only produces a damaged-package error, and a moved or deleted one an `io` error.
- [A legitimate collection on a slow disk could need more than its time limit] → the limit is generous (a 1 GB file
  gets about 4 minutes, where `quick_check` takes seconds); such a package is refused as damaged, never half-read.
- [Holding all rows in memory] → bounded by the 50,000-card and 1 GB limits. During the transfer from the child the
  data is held about three times over (the child's rows, the serialized message, the parent's copy), so a collection
  near 1 GB could briefly need around 3 GB. Accepted for now, since real collections are far smaller than the limit.
- [Orphaned reader] → if the main process crashes or is killed with `SIGKILL` while the reader is stuck inside SQLite,
  the `exit` hook doesn't run and the reader keeps going until it finishes or is killed by hand. A normal quit is
  covered by the hook. Known residual risk; no watchdog is built.

## Assumptions

- The entry limit (65,534), the media list cap and schema version check are listed in the proposal's assumptions.
- Time limit: 30 s plus 0.2 s per MB of collection, capped at 5 minutes. These numbers are a judgement call: far
  more than a sound collection needs (`quick_check` takes seconds near 1 GB), short enough to give up on a stuck one.
- Stale temporary folders are swept at the start of each `readPackage` (in the folder it uses) rather than from
  `AppContext.start`, so the sweep needs no change to the shared context and also covers a non-default folder.
- `VR_COLLECTION_READER` overrides the child script's path and `VR_COLLECTION_READER_EXEC` its binary; only tests set
  them.
- Verified that a packaged build (electron-builder Linux `--dir`) forks `app.asar/out/main/collectionReader.js` under the
  app binary and loads the unpacked better-sqlite3; the macOS build uses the same layout.
