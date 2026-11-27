## ADDED Requirements

### Requirement: Reading a newer-format deck package
The system SHALL read a deck package (.apkg) in the newer format, whose collection, media list and media files are
compressed, into the same contents it reads from an older-format package with the same content, preferring the
newer collection over any older-format collection in the package. A note type is cloze when its settings say so or,
if they can't be read, when one of its notes has a cloze marker in its first field.

#### Scenario: Same contents as the older format
- **GIVEN** a newer-format package and an older-format package holding the same note types, nested decks, notes,
  cards, review log and one image
- **WHEN** both are read
- **THEN** their contents are equal apart from the format they name, deck names use `::` between levels, and the
  image's bytes read the same from both

#### Scenario: Newer collection preferred over the placeholder
- **GIVEN** a package holding a newer-format collection and a placeholder original collection
- **WHEN** it is read
- **THEN** the contents come from the newer collection

#### Scenario: Note type settings can't be read
- **GIVEN** a newer-format package whose cloze note type's settings can't be decoded and whose standard note type's
  settings can't be decoded either
- **WHEN** it is read
- **THEN** the note type whose notes have cloze markers in their first field is cloze and the other is not

#### Scenario: Filtered deck
- **GIVEN** a newer-format package with a filtered deck
- **WHEN** it is read
- **THEN** that deck is marked filtered

### Requirement: Bounded decompression
The system SHALL bound every decompression of a newer-format package: the collection plus the media list's sizes
within the 1 GB uncompressed limit, the media list within its size cap and the entry limit, each media file within
its listed size, and a stream's memory and work in proportion to its output. Past a bound it SHALL refuse the
package with a readable error, keeping no output beyond it; it SHALL stay responsive and cancellable meanwhile.

#### Scenario: Collection that decompresses past the limit
- **GIVEN** a newer-format package whose small compressed collection decompresses to more than the uncompressed
  limit
- **WHEN** it is read
- **THEN** a readable error says the package is too large and no temporary files remain

#### Scenario: Media list that is too big
- **GIVEN** a newer-format package whose media list decompresses past its size cap, or lists more media files than
  the entry limit
- **WHEN** it is read
- **THEN** it is refused with a readable error and no temporary files remain

#### Scenario: Media file that decompresses past its listed size
- **GIVEN** a newer-format package whose media file decompresses to more bytes than the media list gives for it
- **WHEN** that media file is read
- **THEN** a readable error says the package is damaged

#### Scenario: Small media file asking for a large window
- **GIVEN** a newer-format package whose small media file's compressed stream declares a window far larger than the
  file's listed size (whether or not it also declares its content size), followed by many tiny blocks
- **WHEN** that media file is read
- **THEN** it is decoded using no more memory than its listed size needs, and refused promptly as soon as it passes
  that size

#### Scenario: Stream that makes decompression slow
- **GIVEN** a newer-format package whose collection or media list is a stream of many tiny blocks or tiny frames,
  each asking for a large window
- **WHEN** it is read
- **THEN** it is refused within a second with a readable error, and the app keeps responding meanwhile

#### Scenario: Cancelling while the media list is decompressed
- **GIVEN** a newer-format package whose media list takes a while to decompress
- **WHEN** the read is cancelled during it
- **THEN** it is rejected as cancelled and no temporary files remain

#### Scenario: Stream asking for too much memory
- **GIVEN** a newer-format package whose collection stream declares a decompression window over 8 MB
- **WHEN** it is read
- **THEN** it is refused with a readable error before that memory is used, and no temporary files remain

### Requirement: Decompression time limit
The system SHALL decompress a newer-format package's collection, media list and media files away from the app's main
thread, stopping any decompression that outlasts a time limit growing with its output cap (5 s plus 1 s per 64 MB, at
most 5 minutes) and refusing the package with a readable error. Cancelling a read SHALL stop its decompression at
once, and a decompression that fails or crashes SHALL be refused as damaged, leaving no temporary files.

#### Scenario: Stream that keeps the decoder busy without input
- **GIVEN** a newer-format package whose collection, media list or media file is a tiny compressed stream whose
  sequences keep the decoder copying for minutes
- **WHEN** it is read
- **THEN** decompression stops at its time limit, it is refused with a readable error saying it takes too long to
  unpack, the app keeps responding meanwhile and no temporary files remain

#### Scenario: Cancelled during a long decompression
- **GIVEN** a newer-format package whose decompression takes a long time
- **WHEN** the read is cancelled
- **THEN** decompression stops at once, the read is rejected as cancelled and no temporary files remain

#### Scenario: Decompression crashes
- **GIVEN** decompression fails unexpectedly while the collection is decompressed
- **WHEN** a newer-format package is read
- **THEN** it is refused as damaged and no temporary files remain

### Requirement: Damaged newer-format packages
The system SHALL refuse as damaged, with a readable error naming the deck package (.apkg), a newer-format package
whose compressed collection, media list or media file can't be decompressed, whose media list or settings can't be
decoded, or whose media file doesn't match its listed checksum, and leave no temporary files. The decompressed
collection SHALL get the same structure and integrity checks and time limit as an older-format collection.

#### Scenario: Corrupt compressed collection
- **GIVEN** a newer-format package whose compressed collection is corrupt or cut short
- **WHEN** it is read
- **THEN** a readable error says the package is damaged and no temporary files remain

#### Scenario: Corrupt media list
- **GIVEN** a newer-format package whose media list can't be decompressed or decoded
- **WHEN** it is read
- **THEN** a readable error says the package is damaged and no temporary files remain

#### Scenario: Media file that fails its checksum
- **GIVEN** a newer-format package whose media file's bytes don't match the media list's checksum for it
- **WHEN** that media file is read
- **THEN** a readable error says the package is damaged

#### Scenario: Hostile newer-format collection
- **GIVEN** a newer-format package whose decompressed collection defines a table as a view, or has a trigger
- **WHEN** it is read
- **THEN** it is refused promptly as damaged and no temporary files remain

#### Scenario: Newer-format collection of another schema version
- **GIVEN** a newer-format package whose collection has a schema version other than the newer format's
- **WHEN** it is read
- **THEN** a readable error says the collection version can't be imported

### Requirement: Later package versions refused
The system SHALL refuse a deck package whose package information names a package version later than the newer
format, with a readable error saying it uses a newer package format than the app can read.

#### Scenario: Unknown later version
- **GIVEN** a package whose package information names a version after the newer format
- **WHEN** it is read
- **THEN** a readable error says the package uses a newer format than the app can read and no temporary files remain

## REMOVED Requirements

### Requirement: Newer package format refused
**Reason**: Newer-format packages are now read (see "Reading a newer-format deck package").
**Migration**: None needed; callers receive `PackageContents` for these packages instead of a `newer_format` error,
which is now only used for package versions later than the newer format.
