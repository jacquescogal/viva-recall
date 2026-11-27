# deck-package-import Specification

## Purpose

Lets users bring decks saved as deck packages (.apkg) into the app, by reading an untrusted package safely within
fixed limits into typed contents that the import preview and the import itself build on.

## Requirements

### Requirement: Reading an older-format deck package
The system SHALL read a deck package (.apkg) in the older format into its contents: note types (id, name, cloze or
not, field names in order, template count), decks (id and full `::` name), the scheduler version, the collection's
creation time, notes (id, note type, fields in order, tags), cards (id, note, deck, template ordinal, queue, type,
interval, due, reviews, lapses), review log entries (time, card, answer button, review type, time taken) and the media
list. Missing text is empty.

#### Scenario: Small package with every kind of content
- **GIVEN** a package with a two-field note type, a cloze note type, nested decks, tagged notes, a suspended card,
  review log entries and one image
- **WHEN** it is read
- **THEN** the contents list every note type, deck, note, card and review log entry with the package's ids, fields
  and tags, the suspended card has the suspended queue, and the media list has the image's filename

#### Scenario: The later older-format collection is preferred
- **GIVEN** a package holding both older-format collection files, the later (version 2.1) one and the original one
- **WHEN** it is read
- **THEN** the contents come from the later collection file

#### Scenario: Card scheduling state
- **GIVEN** a package with a review card that has an interval, a due day, reviews and lapses but no review log
- **WHEN** it is read
- **THEN** the card's interval, due day, review count and lapse count are in the contents, with the collection's
  creation time that its due day counts from

#### Scenario: Missing note text
- **GIVEN** a package with a note whose identifier, fields and tags are missing (SQL NULL)
- **WHEN** it is read
- **THEN** the note has an empty identifier, one empty field and no tags, never the text "null"

### Requirement: Package size limits
The system SHALL refuse, with a readable error and before extracting any entry, a package file over 500 MB, a
package whose entries together declare more than 1 GB uncompressed, a package with more than 65,534 entries and a
collection with more than 50,000 cards. It SHALL stop extracting an entry as soon as it produces more bytes than it
declares, and refuse the package.

#### Scenario: Declared contents over the uncompressed limit
- **GIVEN** a package whose entries declare more than the uncompressed limit in total
- **WHEN** it is read
- **THEN** a readable error says the package is too large, nothing is extracted and no temporary files remain

#### Scenario: Entry that unpacks to more than it declares
- **GIVEN** a package whose collection entry declares a smaller size than it really unpacks to
- **WHEN** it is read
- **THEN** extraction stops at the declared size, a readable error says the package is damaged and no temporary
  files remain

#### Scenario: Too many cards
- **GIVEN** a package whose collection has more cards than the card limit
- **WHEN** it is read
- **THEN** a readable error gives the card count and the limit

### Requirement: Unreadable packages
The system SHALL refuse a file that is not a zip archive, a package with no collection, and a damaged package with a
readable error naming the deck package (.apkg), leaving no temporary files. It SHALL read the collection in a separate
process, stopped and the package refused as damaged if it outlasts a time limit that grows with its size or ends
without an answer. Views, virtual tables, generated columns, triggers and corrupt storage SHALL be refused as damaged
before rows are read.

#### Scenario: Not a zip archive
- **WHEN** a file that is not a zip archive is read
- **THEN** a readable error says it isn't a deck package and no temporary files remain

#### Scenario: No collection
- **WHEN** a zip archive with no collection inside is read
- **THEN** a readable error says the package has no collection and no temporary files remain

#### Scenario: Collection table replaced by a view
- **GIVEN** a package whose collection defines its cards or notes as an endless view instead of a table
- **WHEN** it is read
- **THEN** it is refused promptly as damaged and no temporary files remain

#### Scenario: Corrupt collection structure
- **GIVEN** a package whose collection's cards or review log is stored so that reading it would revisit the same data
  hundreds of times over
- **WHEN** it is read
- **THEN** it is refused promptly as damaged and no temporary files remain

#### Scenario: Collection whose structure can't be loaded in time
- **GIVEN** a package whose collection stores its own table of contents so that loading it would revisit the same
  data hundreds of times over
- **WHEN** it is read
- **THEN** reading stops at the time limit, it is refused as damaged, the reading process is no longer running and
  no temporary files remain

#### Scenario: Reading process ends without an answer
- **GIVEN** the process reading the collection exits before it answers, or can't be started
- **WHEN** a package is read
- **THEN** it is refused as damaged and no temporary files remain

#### Scenario: Generated column or trigger in the collection
- **GIVEN** a package whose collection has a generated column on one of its tables, or a trigger
- **WHEN** it is read
- **THEN** it is refused as damaged and no temporary files remain

### Requirement: File-system failures while reading a package
The system SHALL report with a readable error naming the deck package (.apkg), not as damage, a temporary folder that
can't be created or written (for example a full disk) and a package file that can no longer be read when its media is
read. A failure to remove a temporary folder SHALL NOT replace the read's result or error. Temporary folders of
earlier reads older than a day SHALL be removed when a package is read.

#### Scenario: Temporary folder can't be created
- **GIVEN** the temporary folder can't be created
- **WHEN** a package is read
- **THEN** a readable error says the package can't be unpacked because the temporary folder can't be written

#### Scenario: Package moved before its media is read
- **GIVEN** a package that was read and then moved
- **WHEN** one of its media files is read
- **THEN** a readable error says the package can't be read any more and may have been moved or deleted

#### Scenario: Left-over temporary folders
- **GIVEN** a reader's temporary folder left from more than a day ago and one from just now
- **WHEN** a package is read
- **THEN** the old folder is removed and the recent one is kept

### Requirement: Cancelling a package read
The system SHALL let a caller cancel reading a deck package (.apkg). Cancelling SHALL stop the process reading the
collection, reject the read with a cancellation error rather than a damaged-package one, and remove its temporary
folder.

#### Scenario: Read cancelled while the collection is being read
- **GIVEN** a package whose collection is being read
- **WHEN** the read is cancelled
- **THEN** it is rejected as cancelled, the reading process is no longer running and no temporary files remain

#### Scenario: Read cancelled before it starts
- **WHEN** a package is read with a request that is already cancelled
- **THEN** it is rejected as cancelled, no reading process is started and no temporary files remain

### Requirement: Newer package format refused
The system SHALL refuse a deck package whose collection is only in the newer format, with a user-facing error saying
that this package format isn't supported yet, even when the package also holds a placeholder older-format collection.

#### Scenario: Only the newer collection format
- **GIVEN** a package holding a newer-format collection, a placeholder original collection and no later
  older-format collection
- **WHEN** it is read
- **THEN** a readable error says the package uses a newer format that can't be imported yet

### Requirement: Safe media access
The system SHALL make a package's media reachable only through the media list's numeric index entries, read each media
file's bytes into memory only when asked, never extract an entry whose name could leave a folder, and never write
media to disk by name.

#### Scenario: Media named to escape a folder
- **GIVEN** a package whose media list names index entry `0` as `../../evil`, and which also holds an entry named
  `../../evil`
- **WHEN** it is read and its media is read
- **THEN** the media list has one item for index `0` whose bytes are entry `0`'s, the entry named `../../evil` is not
  reachable, and no file is written by either name

### Requirement: Reading leaves the study data untouched
The system SHALL read a deck package without writing to the study database, and SHALL open the package's collection
read-only from a copy in a temporary folder of its own that is removed whether the read succeeds or fails.

#### Scenario: Temporary copy removed
- **WHEN** a package is read, successfully or not
- **THEN** its temporary folder no longer exists and the study database is unchanged
