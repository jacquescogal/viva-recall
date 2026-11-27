# Proposal: read deck packages (.apkg) in the older format

## Why

Users arrive with decks saved as deck packages (.apkg), and the app can only import delimited text. Before a deck
package can be previewed and imported (later tasks), the app needs a safe reader that unpacks an untrusted package
within fixed limits and turns its collection into typed data, without touching the study database.

## What Changes

- New dependency `fflate` (MIT) for DEFLATE decompression; `THIRD_PARTY_NOTICES.md` regenerated.
- New module `src/main/import/package/` with `readPackage(path, limits?)`, which:
  - refuses files over 500 MB, packages whose listed contents unpack to over 1 GB, packages with too many entries,
    and collections with over 50,000 cards, before extracting anything;
  - reads the zip's central directory itself and inflates one entry at a time, stopping as soon as an entry
    produces more bytes than it declared, so nothing is extracted beyond the limit;
  - ignores entries whose names could escape a folder (`..`, absolute, backslashes, drive letters, NUL);
  - copies the later older-format collection file (or else the original one) into its own temporary folder, opens it read-only,
    checks its tables are plain tables (no views, virtual tables, generated columns or triggers) and its storage
    passes a quick integrity check, reads note types,
    decks, scheduler version, notes, cards and review log, and always removes the folder;
  - reads the media list and returns lazy byte readers for each media file, looked up by its index entry only;
  - refuses a package in the newer collection format with a message saying that format isn't supported yet;
  - throws a typed `PackageError` with a readable message for every refusal.
- Returns a documented `PackageContents` type that the newer-format reader and import planning build on.

## Capabilities

### New Capabilities

- `deck-package-import`: reading a deck package (.apkg) safely into typed contents. Later tasks add the newer
  format, the import preview and the import itself to this capability.

### Modified Capabilities

None.

## Impact

- `package.json`, `package-lock.json`, `THIRD_PARTY_NOTICES.md` (one new runtime dependency).
- New files under `src/main/import/package/` (reader, zip reading, types, tests). No UI, IPC, database or migration
  changes; nothing is wired into the app yet.

## Assumptions

- **Entry-count limit is 65,534.** The human set size and card limits; this is the most a zip without zip64 can count
  (zip64 is refused), it holds 50,000 cards with an image each, and it bounds the central directory parsing.
- **The media list is capped at 16 MB** and refused as damaged above that; a real one is a few bytes per file.
- **Collection structure is checked before reading.** The collection's tables must be plain tables with no generated
  columns, and it must have no triggers; anything else is refused as damaged, since a view or generated column could
  run endless work when read. Its storage structure must also pass SQLite's quick integrity check, since a corrupt
  b-tree can make a plain table's scan effectively endless.
- **"Newer format" means the newer collection file is present and the later older-format one is not.** Packages in
  the newer format also carry a small placeholder original collection for older readers, so that placeholder must
  not be read as the real collection.
- **Unsafe entry names are ignored, not fatal.** Such an entry is never extracted or reachable; the rest of the
  package still reads. Media is reached only through the media list's numeric index entries.
- **A media list entry whose data is missing** is left out of `media` and its filename listed in `missingMedia`.
- **Zip64, encrypted entries and compression other than stored/DEFLATE are refused** as unsupported; packages within
  the limits never need zip64.
- **Collection schema version 11 only.** The older format always uses it; anything else is refused as unsupported.
- **A few extra fields are returned** beyond the task's list because import planning needs them: each note type's
  templates (name, front and back format), each deck's filtered flag, each card's original deck in a filtered deck,
  and each note's guid.
- **Each extracted entry's CRC-32 is checked**, and a mismatch is reported as a damaged package.
