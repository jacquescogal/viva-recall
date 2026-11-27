# Proposal: read deck packages (.apkg) in the newer format

## Why

Deck packages made by current versions of the app that exports them use a newer package format: the collection is
a Zstandard-compressed schema-18 database, the media list is compressed protobuf and every media file is compressed.
The reader refuses these today, so most packages users bring can't be imported. Reading them into the same
`PackageContents` means the import preview and planning never need to know which format a package used.

## What Changes

- New runtime dependency `fzstd` (MIT, pure-JS Zstandard decompression); `THIRD_PARTY_NOTICES.md` regenerated.
- When the newer collection file is present it is preferred over every older-format collection file (newer packages
  carry a placeholder original collection for older readers).
- Its collection is decompressed, bounded, into the read's temporary folder and read in the same killable child
  process, with the same structure check, quick integrity check and size-based time limit, from the schema-18
  tables: note types, fields, templates, decks, config, notes, cards and review log.
- A note type's kind (standard or cloze) comes from its protobuf config; if that can't be read, a note type is cloze
  when any of its notes has a cloze marker in its first field. Deck names are returned with `::` between levels.
- The compressed protobuf media list is decoded (a media file's entry is its position in the list) and each media
  file is decompressed on demand, bounded by its listed size and checked against its listed SHA-1.
- Zstandard decompression is bounded everywhere: output caps (the 1 GB uncompressed limit for the collection plus
  the media list's sizes, 16 MB for the media list, each media file's listed size), a cap on the media list's entry
  count, each frame's window capped at the stream's output cap and at 8 MB, and a work budget in proportion to the
  output, with the work done in slices that yield to the event loop and check for cancellation. A decompression bomb
  or a stream crafted to be slow is refused with a
  `PackageError` before its output is kept.
- A package whose `meta` entry names a package version later than the newest known one is refused as a newer format.
- **REMOVED** the "Newer package format refused" requirement: such packages are now read.
- `PackageContents.format` gains the value `'newer'`; the shape is otherwise unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-package-import`: adds reading newer-format packages, bounded decompression, damaged newer-format packages
  and refusing later package versions; removes the newer-format refusal.

## Impact

- `package.json`, `package-lock.json`, `THIRD_PARTY_NOTICES.md` (one new runtime dependency).
- `src/main/import/package/`: `readPackage.ts`, `collection.ts`, `collectionReader.ts`, `readCollectionInChild.ts`,
  `types.ts` (additive), new `zstd.ts` and `protobuf.ts`, tests. `plan.ts`/`clean.ts` (T-103) are not touched.
- No UI, IPC, database or migration changes.

## Assumptions

- **`format` widens to `'legacy' | 'newer'`.** It is the one field that tells the two apart; widening the union is
  additive. Everything else in `PackageContents` is the same for the same content.
- **Preference order is newer collection, then the later older-format one, then the original.** A package holding
  the newer collection file is a newer package; its older-format files are placeholders.
- **Only collection schema version 18 is read from the newer collection file.** That is the version exports write;
  anything else is refused as unsupported, like any other unknown version.
- **The uncompressed limit covers everything unpacked.** The media list's listed sizes plus the decompressed
  collection must stay within 1 GB, so a package can't unpack to more than the human-set limit by spreading its size
  over media; over it is `too_large`, the same message as the zip-level check.
- **The media list's entry count is capped at the entry limit (65,534)**; each media file needs its own zip entry,
  so more can't be real. Over it is `too_many_entries`.
- **An 8 MB decompression window cap** (what compression levels up to 19 use) is applied; a stream asking for more
  is refused as unsupported rather than allocated. The decoder's cost per block grows with the window, so the
  reference decoder's 128 MB limit would make even honest 1 GB collections take minutes. Packages compressed at the
  "ultra" levels or with long-distance matching are refused.
- **A window larger than the output cap is decoded with a smaller one, not refused.** Streaming encoders that don't
  know the input size declare their level's window (2 MB at the default level) even for a 10-byte file, so refusing
  would reject real media; no valid back reference within the cap can need more than the cap.
- **Every decode runs in a worker thread with a wall-clock limit** (5 s plus 1 s per 64 MB of output cap, at most
  5 min), refused as `unsupported` past it. The decoder can be made to spin inside one call where no accounting can
  see it; see design.md. One worker serves a whole package read, including its later media reads.
- **A stored zstd dictionary id is refused as damaged**: exports never use dictionaries and the decoder has none.
- **Unicode case-insensitive name ordering.** The schema-18 tables declare a name collation the app's SQLite doesn't
  have, which makes the quick integrity check fail on every real package. Before the read-only connection is opened,
  the child rewrites that collation name to SQLite's built-in case-insensitive one in the temporary copy's schema
  text only. The reading connection stays read-only; see design.md.
- **Cloze fallback looks at the first field of the note type's notes**, as the task asks; templates are not used.
- **A media entry's legacy zip name is honoured** when the media list gives one (it is still numeric), else the
  position in the list is the entry name.
- **A media file's SHA-1 is checked when the media list gives one**, as the zip CRC is for older packages.
- **A `meta` entry that can't be decoded is refused as damaged**; a missing one is fine (older packages have none).
