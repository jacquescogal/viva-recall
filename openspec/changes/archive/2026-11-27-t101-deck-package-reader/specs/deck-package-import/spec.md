# Spec Delta

## Purpose

Lets users bring decks saved as deck packages (.apkg) into the app, by reading an untrusted package safely within
fixed limits into typed contents that the import preview and the import itself build on.

## ADDED Requirements

### Requirement: Reading an older-format deck package
The system SHALL read a deck package (.apkg) in the older format into its contents: note types (id, name, whether it
is a cloze type, field names in order, template count), decks (id and full `::` name), the scheduler version, notes
(id, note type, fields in order, tags), cards (id, note, deck, template ordinal, queue, type), review log entries
(time in milliseconds, card, answer button, review type, time taken) and the media list.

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
readable error that names the deck package (.apkg), and SHALL leave no temporary files behind. A collection whose
tables are views or virtual tables, have generated columns, or which has triggers, or whose storage structure is
corrupt, SHALL be refused as damaged before any of its rows are read.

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

#### Scenario: Generated column or trigger in the collection
- **GIVEN** a package whose collection has a generated column on one of its tables, or a trigger
- **WHEN** it is read
- **THEN** it is refused as damaged and no temporary files remain

### Requirement: Newer package format refused
The system SHALL refuse a deck package whose collection is only in the newer format, with a user-facing error saying
that this package format isn't supported yet, even when the package also holds a placeholder older-format collection.

#### Scenario: Only the newer collection format
- **GIVEN** a package holding a newer-format collection, a placeholder original collection and no later
  older-format collection
- **WHEN** it is read
- **THEN** a readable error says the package uses a newer format that can't be imported yet

### Requirement: Safe media access
The system SHALL make a package's media reachable only through the media list's numeric index entries, read each
media file's bytes into memory only when asked, never extract an entry whose name could leave a folder, and never
write media to disk by name.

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
