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

### Requirement: Package import field mappings
The system SHALL plan a deck package (.apkg) import without changing any stored data, with one field mapping per
note type that the user can change. A note type's default maps its first field to the question and its second (or,
with one field, the first) to the answer.

#### Scenario: Default mappings
- **GIVEN** a package with a note type with fields Front and Back
- **WHEN** its import is planned
- **THEN** the note type maps Front to the question and Back to the answer, and nothing is stored

#### Scenario: Swapped mapping
- **GIVEN** a note type with fields Front and Back
- **WHEN** its import is planned with Back mapped to the question and Front to the answer
- **THEN** each planned card asks the Back field and is answered by the Front field

### Requirement: Package images and sounds
The system SHALL turn an image in a field into an image reference to that package media file, stored like any card
image. An image over 5 MB, of a type other than PNG, JPEG, GIF or WebP, damaged, or missing from the package SHALL be
left out and counted by reason. Sound references SHALL be dropped and counted.

#### Scenario: Image and sound in a field
- **GIVEN** a field 'Look <img src="a.png"> [sound:a.mp3]' and a PNG image a.png in the package
- **WHEN** it is planned
- **THEN** the text holds an image reference to a.png's content, a.png is listed for storing, and one sound is counted
  as dropped

#### Scenario: Images that can't be kept
- **GIVEN** fields referencing an image over 5 MB, an SVG image and a file missing from the package
- **WHEN** they are planned
- **THEN** none of them is referenced and one each is counted as too large, unsupported and missing

### Requirement: Package decks, tags and suspension
The system SHALL put each planned note in the nested decks of its package deck path (a filtered deck's card in its
home deck), resolved against existing decks as other imports do. Note tags SHALL follow the tag rules, invalid ones
dropped and counted. A suspended package card SHALL be planned as suspended by the user.

#### Scenario: Nested deck, tags and a suspended card
- **GIVEN** a note in deck 'Bio::Cells' with tags 'ch4', 'exam::1' and a tag longer than the tag limit, whose card is
  suspended
- **WHEN** its import is planned
- **THEN** the card targets the new nested decks Bio / Cells, gets the tags 'ch4' and 'exam::1', one tag is counted as
  dropped, and the card is planned as suspended by the user

### Requirement: Package import card limit
The system SHALL refuse to plan a package import that would create more than 50,000 cards, with a readable error
giving the count and the limit, rather than importing only part of it.

#### Scenario: Too many cards to import
- **GIVEN** package contents that would make more than 50,000 cards
- **WHEN** its import is planned
- **THEN** a readable error gives the number of cards and the 50,000 limit and no plan is made

### Requirement: Package card identity for review history
The system SHALL keep, for each planned card, the package note's identifier, the package card's ordinal and
scheduling state, and that card's review log entries in order, so the import can bring the card's review history.

#### Scenario: Reviews follow their card
- **GIVEN** a two-template note whose first card has two review log entries and whose second card has one
- **WHEN** its import is planned
- **THEN** the planned card carries the note's identifier, ordinal 0, its scheduling state and its two entries, oldest
  first, and the second card's entry is not carried

### Requirement: Package import plan summary
The system SHALL give the preview the number of cards to import, suspended cards, new decks, distinct and dropped
tags, image and sound counts, skipped notes and cards by reason each with a message, a summary per note type (its
fields, mapping, notes, notes planned, skip reasons) and sample cards. Every planned text SHALL read back through the
formatting parser as the converted text.

#### Scenario: Summary of a mixed package
- **GIVEN** a package with two standard notes (one with a reverse card), one cloze note and one note of a missing note
  type
- **WHEN** its import is planned
- **THEN** the summary counts two cards to import, one cloze note, one note of a missing note type and one reverse
  card as skipped, each with its message, shows each note type's own skip reasons, and lists sample cards with their
  deck and tags

#### Scenario: Skip messages
- **WHEN** the preview shows why cloze notes, reverse-only notes and reverse cards are skipped
- **THEN** each message says that card type isn't supported and names no other app

### Requirement: Free cards from standard notes
The system SHALL plan each standard note's first-template card as one free card. Its second-template (reverse) card
and cards at the third or later template SHALL be skipped and counted, for notes that are imported. A note with no
first-template card SHALL be skipped and counted, as a reverse-only note when it has a second-template card.

#### Scenario: Two templates make one free card
- **GIVEN** a note type with fields Front and Back and two templates, and a note with cards at both
- **WHEN** its import is planned
- **THEN** the note becomes one free card asking Front and answered by Back, and one reverse card is counted as
  skipped

#### Scenario: Only a reverse card
- **GIVEN** a note with a card at the second template only
- **WHEN** its import is planned
- **THEN** no card is planned for it and it is counted as skipped for having only a reverse card

#### Scenario: Reverse and further templates are skipped
- **GIVEN** a note with cards at the first, second and third templates
- **WHEN** its import is planned
- **THEN** it becomes one free card, and one reverse card and one further-template card are counted as skipped

#### Scenario: Repeated first-template card
- **GIVEN** a damaged package whose note has two cards at the first template
- **WHEN** its import is planned
- **THEN** it becomes one free card and the other card is counted with the further-template cards

#### Scenario: Skipped notes' cards are not counted
- **GIVEN** a note with cards at the first and second templates whose question is a duplicate
- **WHEN** its import is planned
- **THEN** the note is counted as a duplicate and its reverse card is not counted

### Requirement: Package field conversion to formatting source
The system SHALL convert package field markup into the app's formatting source and SHALL never pass markup through:
bold and italic become their markers, line breaks and blocks become new lines, list items become '- ' items, inline
and display maths become '$…$' and '$$…$$', other markup is removed with entities decoded, and literal formatting
characters are escaped so plain text stays plain.

#### Scenario: Formatting, maths and unknown markup
- **GIVEN** a field '<b>Water</b> is H<sub>2</sub>O \(x^2\)'
- **WHEN** it is converted
- **THEN** it becomes '**Water** is H2O $x^2$'

#### Scenario: Literal characters stay literal
- **GIVEN** a field 'Costs $5 &amp; 2*3*4 = snake_case &lt;b&gt;'
- **WHEN** it is converted and shown as plain text
- **THEN** the plain text is 'Costs $5 & 2*3*4 = snake_case <b>' and no formatting is read from it

#### Scenario: Lines and lists
- **GIVEN** a field 'Steps<div>first</div><ul><li>one</li><li>two</li></ul>'
- **WHEN** it is converted
- **THEN** it becomes the line 'Steps', the line 'first' and a two-item list 'one', 'two'

#### Scenario: Formatting that would not read back is dropped
- **GIVEN** a field with bold inside a word, 'H<b>2</b>O'
- **WHEN** it is converted
- **THEN** it becomes 'H2O' with no stray markers

### Requirement: Duplicate package questions
The system SHALL skip, and count as duplicates, a note whose question already exists in its target deck or earlier
in the same package.

#### Scenario: Question already in the target deck
- **GIVEN** a target deck holding the question 'What is ATP?'
- **WHEN** a package note with the question 'What is ATP?' in that deck is planned
- **THEN** it is skipped and counted as a duplicate

#### Scenario: Question repeated in the package
- **GIVEN** two package notes in the same deck whose questions differ only in case
- **WHEN** they are planned
- **THEN** the first is planned and the second is skipped and counted as a duplicate

### Requirement: Cloze notes skipped in a package import
The system SHALL NOT plan notes of a cloze note type: each SHALL be skipped and counted, with a message saying cloze
notes aren't supported, and its images SHALL NOT be read.

#### Scenario: Cloze note skipped
- **GIVEN** a cloze note '{{c1::Paris}} is the capital of {{c2::France}}' with cards at ordinals 0 and 1
- **WHEN** its import is planned
- **THEN** no card is planned for it, one cloze note is counted as skipped, and its note type's summary shows it

### Requirement: Hostile package fields
The system SHALL convert any package field in time linear in its length and without failing, whatever its markup:
bold and italic nesting SHALL be capped, and unclosed maths, comments, tags, sounds and images SHALL not be searched
for again from every opener. A mapped field over 1 MB SHALL make its note invalid. Character references SHALL never
decode to a lone surrogate.

#### Scenario: Deeply nested bold
- **GIVEN** a field opening bold 5,000 times before its text
- **WHEN** it is converted
- **THEN** it becomes bold text, without an error

#### Scenario: Unclosed delimiters
- **GIVEN** fields of hundreds of kilobytes repeating an unclosed maths opener, an empty script element, an unclosed
  image tag or an unclosed sound reference
- **WHEN** they are converted
- **THEN** each finishes in well under two seconds

#### Scenario: Many images in one field
- **GIVEN** a note whose field references 20,000 distinct images in the package
- **WHEN** its import is planned
- **THEN** the plan lists all 20,000 images within a second

#### Scenario: Field over the size cap
- **GIVEN** a note whose mapped answer field is over 1 MB
- **WHEN** its import is planned
- **THEN** it is skipped and counted as invalid, and the images that field references are not read

### Requirement: Committing a package import
The system SHALL commit a planned deck package (.apkg) import in one transaction, re-checked against the decks and
questions stored at commit time: it SHALL create the planned decks, one free card per planned note (no notes or
sibling cards), their tags and their suspension, queue generation per the import mode as the text import does, and
return the counts. Any failure SHALL leave no deck, card, note, tag or review-log entry from it.

#### Scenario: Planned cards committed
- **GIVEN** a planned import of two notes into a new nested deck 'Bio::Cells', one tagged 'ch4' and one suspended
- **WHEN** it is committed in self-marked mode
- **THEN** the decks Bio and Cells exist, two ready, self-marked free cards are in Cells with no note, one has
  the tag 'ch4', the other is suspended by the user, and the result counts two cards imported

#### Scenario: Failure partway through
- **GIVEN** a planned import whose transaction fails after half of its cards were written
- **WHEN** it is committed
- **THEN** no deck, card, note, tag or review-log entry from it remains, and the images it stored beforehand are
  referenced by nothing and removed by a later media sweep

#### Scenario: Data changed since the plan
- **GIVEN** a planned import whose new deck 'Bio' was created by the user, and one of whose questions was added to
  its target deck, after the import was planned
- **WHEN** it is committed
- **THEN** its cards go into the existing deck Bio without a second deck of that name, and the card whose question
  is now stored is skipped and counted as a duplicate

#### Scenario: Generate mode
- **WHEN** a planned import is committed in generate mode
- **THEN** its cards are saved queued and generation is queued for them after the commit

### Requirement: Review history at package import
With review history on, the system SHALL write each imported card's replayed review history as review-log entries
of source 'imported' with no mark, and SHALL set its schedule to the replay's final state, so it is due or not due by
that history. With history off, imported cards SHALL start new with no review-log entries. At most 250,000 entries
SHALL be written per import: past that, each card's oldest entries are left out while its schedule still comes
from its whole history.

#### Scenario: History on
- **GIVEN** a planned import of a card with three review log entries and a card with none
- **WHEN** it is committed with history on
- **THEN** the first card has three 'imported' review-log entries with no mark, its schedule equals the replay's
  final state and it is due or not due by that state's due date, and the second card is new

#### Scenario: History off
- **WHEN** the same import is committed with history off
- **THEN** both cards are new and have no review-log entries

#### Scenario: More history than the entry cap
- **GIVEN** a planned import whose cards carry more replayable entries than the cap
- **WHEN** it is committed with history on
- **THEN** exactly the cap's number of newest entries is written, each card's schedule equals its full replay's
  final state, and the result counts the entries left out

### Requirement: Package images stored at import
The system SHALL store the images a planned import references before its transaction, by reading each again from
the package, checking it against its checked size and hash, and storing it as a card image. An image that no longer
matches SHALL refuse the import with a readable error before anything is written to the study database.

#### Scenario: Images stored
- **GIVEN** a planned import whose card references a PNG image of the package
- **WHEN** it is committed
- **THEN** the image is stored under its hash and the card's text references it

#### Scenario: Image changed since it was checked
- **GIVEN** a planned image whose bytes no longer hash to the planned hash
- **WHEN** the import is committed
- **THEN** it is refused with a readable error and no deck or card from it exists

### Requirement: Package import off the main thread
The system SHALL read a deck package, check its images, plan its import and replay its history in a worker thread,
never on the main thread, each step within a time limit and cancellable. Cancelling or passing a time limit SHALL
reject the step (as cancelled, or with a readable error), stop the worker and its collection reader, and store
nothing. The session SHALL let a caller re-plan with other mappings or options and commit, without a UI.

#### Scenario: Open, re-plan and commit
- **GIVEN** a package file
- **WHEN** an import session opens it, plans it with a swapped mapping and commits it
- **THEN** the preview counts its cards, the re-plan reflects the swapped mapping, and the committed cards ask the
  swapped field

#### Scenario: Cancelled while reading
- **GIVEN** an import session reading a package whose collection is slow to read
- **WHEN** it is cancelled
- **THEN** opening is rejected as cancelled, the worker and the collection reader are no longer running and nothing
  is stored

#### Scenario: Planning that takes too long
- **GIVEN** an import session whose planning outlasts its time limit
- **WHEN** it is planned
- **THEN** planning is rejected with a readable error, the worker is stopped and the app keeps responding

### Requirement: Bounded package media reads
The system SHALL refuse a package image whose listed size is over 5 MB without reading it, SHALL let every media read
be cancelled, and SHALL bound all image reads of one check within an overall time budget, refusing the package with
a readable error past it.

#### Scenario: Image listed over 5 MB
- **GIVEN** a package image whose listed size is over 5 MB
- **WHEN** its images are checked
- **THEN** it is counted as too large and its bytes are never read

#### Scenario: Media read cancelled
- **WHEN** a media read is cancelled
- **THEN** it is rejected as cancelled

#### Scenario: Images that take too long
- **GIVEN** a package whose image reads together outlast the media budget
- **WHEN** its images are checked
- **THEN** the check is refused with a readable error saying its images take too long to read

### Requirement: Deck package choice in the import panel
The import panel SHALL offer "Choose deck package…" next to the delimited file field. Activating it SHALL ask for
the file in a dialog shown by the app's main side (the panel never sends a path or file bytes), then open the
package with progress and a Cancel button. A cancelled dialog SHALL change nothing. All text SHALL call the format a
"deck package", naming its ".apkg" extension where the package is chosen, and name no other app.

#### Scenario: Package picked
- **GIVEN** the import panel is open
- **WHEN** the user activates "Choose deck package…" and picks a package
- **THEN** progress with a Cancel button is shown while it opens, then the package's preview with its file name

#### Scenario: Dialog cancelled
- **WHEN** the user activates "Choose deck package…" and cancels the dialog
- **THEN** the panel is as it was and nothing is opened

### Requirement: Package size refusal wording
A package over the size limit SHALL be refused with its size and the limit only, without naming the file type again.

#### Scenario: Package over the size limit
- **WHEN** a 501 MB package is picked and the limit is 500 MB
- **THEN** the error reads "This deck package is 501 MB; the limit is 500 MB."

### Requirement: Package import preview in the panel
The preview SHALL show the cards to import and new decks, tags, images and history entries; each note type with
question and answer field choices; skipped notes and cards with reasons, cloze notes and reverse cards counted as not
supported; samples drawn with maths and images; "Bring review history", on by default; and the two import modes.
Changing a field choice or the fallback deck SHALL re-plan; quick changes SHALL be planned once, with the latest.

#### Scenario: Preview of a package
- **GIVEN** a package with two notes in Bio::Cells, one with a three-answer history, maths and an image, the other
  with a reverse card
- **WHEN** it is opened in the panel
- **THEN** the preview counts two cards, two new decks, one image and three history entries, shows the Basic note
  type mapped Front to question and Back to answer, says one reverse card is skipped because reverse cards aren't
  supported, and draws the samples with the maths typeset and the image shown

#### Scenario: Field choice changed
- **GIVEN** the preview of that package
- **WHEN** the note type's question field is changed to Back
- **THEN** the preview is re-planned with progress and the samples ask the Back field

#### Scenario: Quick changes
- **WHEN** the question field is changed three times in quick succession
- **THEN** the preview is planned once, with the last choice

### Requirement: Package preview images
A sample image SHALL be drawn from the media store when it is already stored, else read again from the open package
and checked against its hash for the preview only; nothing SHALL be stored before the import is committed. A sample
image that can't be read SHALL be drawn as a placeholder saying it isn't shown in the preview.

#### Scenario: Image not yet stored
- **GIVEN** a package sample referencing an image that is not in the media store
- **WHEN** the preview is shown
- **THEN** the image is drawn and the media store still doesn't hold it

#### Scenario: Image that can't be read
- **GIVEN** a sample image the package can no longer give back
- **WHEN** the preview is shown
- **THEN** a placeholder says the image isn't shown in the preview

### Requirement: Package import from the panel
Import SHALL commit with the chosen options, history checkbox and mode, showing a busy state with the panel's
actions disabled. Unchecked, the cards SHALL arrive new; checked, with their replayed schedule and history. Then the
Library SHALL show the deck and a summary: cards, history entries kept or left out by the cap, images, duplicates,
suspended cards. An import SHALL never navigate: finishing on another screen, it SHALL be announced and its summary
shown on the next Library visit.

#### Scenario: History off
- **GIVEN** the preview with "Bring review history" unchecked
- **WHEN** Import as self-marked is confirmed
- **THEN** two new cards are imported with no review-log entries and the summary says two cards and no history

#### Scenario: History on
- **GIVEN** the preview with "Bring review history" checked
- **WHEN** Import as self-marked is confirmed
- **THEN** the card with history has its three entries and replayed schedule, and the summary says two cards and
  three history entries

#### Scenario: Panel kept open while importing
- **WHEN** the user presses Close, Esc or "Close import", or picks a delimited file, while an import is committing
- **THEN** the panel stays open with focus on the pressed Import button, and the import's summary is shown when it
  ends

#### Scenario: History over the cap
- **WHEN** an import leaves out history entries past the per-import cap
- **THEN** the summary says how many entries were left out

#### Scenario: Import finishes on another screen
- **GIVEN** an import is committing and the user has gone to Write cards and typed a draft
- **WHEN** the import finishes
- **THEN** Write cards stays shown with the draft intact and focus where it was, "Deck package import finished" is
  announced, and the summary is the Library's flash on its next visit

### Requirement: Package import errors and cancelling in the panel
A package over a limit (500 MB file, 50,000 cards, 1 GB unpacked) or in a format that can't be read SHALL be
explained inline, importing nothing. Cancel, or a time limit passing, while opening, re-planning or reading a sample
image SHALL close the package; the panel SHALL say so at once and offer to choose the package again. Closing the
panel SHALL close the package.

#### Scenario: Package over the size limit
- **WHEN** a package file over 500 MB is picked
- **THEN** an inline message says it is too large to import and nothing is imported

#### Scenario: Unreadable file
- **WHEN** a file that isn't a deck package (.apkg) is picked
- **THEN** an inline message says it can't be read as a deck package (.apkg) and nothing is imported

#### Scenario: Cancelled while opening
- **WHEN** the user presses Cancel while a package opens
- **THEN** the package is closed, the panel says the import was cancelled and "Choose deck package…" opens one again

#### Scenario: Cancelled while the file dialog shows
- **WHEN** a cancel arrives while the file dialog is still showing and a file is then picked
- **THEN** that package is not opened and the open is refused as cancelled

#### Scenario: Sample image read passes its time limit
- **WHEN** reading a sample image for the preview passes its time limit
- **THEN** the panel says at once why the package was closed and focus is on "Choose deck package…"

### Requirement: One package import session at a time
Opening a package SHALL stop and close any open still in flight, so only one package worker remains, and the
panel SHALL ignore its button while an open is in flight. A successful commit SHALL close the package and stop its
worker.

#### Scenario: Two quick opens
- **WHEN** a package is opened twice in quick succession
- **THEN** once both opens have settled only one package worker is running, and the first open is rejected as
  cancelled

#### Scenario: Worker stopped after import
- **WHEN** an import is committed successfully
- **THEN** the package is closed and no package worker is running

### Requirement: Opening refused while a package import commits
While a deck package (.apkg) import is being committed, opening a package SHALL be refused with a readable message,
before any file dialog is shown. The refusal SHALL NOT stop, close or slow the commit, which SHALL complete and
report its summary. Nothing but the commit's own request SHALL stop it: a cancel or close from any other request
SHALL leave it and its package open, and no sample image SHALL be read from the package while it runs.

#### Scenario: Open while committing
- **GIVEN** a package commit in progress
- **WHEN** packageImport:open is called
- **THEN** it is refused with a message saying an import is still being committed, no file dialog is shown, and the
  commit completes with its cards stored

#### Scenario: Returning to the Library mid-commit
- **GIVEN** the user started an import, left the Library mid-commit and came back
- **WHEN** they choose a deck package again before the commit has finished
- **THEN** the panel says an import is still being committed, and the first import still finishes and is announced

#### Scenario: Another request cancels mid-commit
- **GIVEN** a package commit in progress
- **WHEN** another panel (or a stale one) cancels or closes the package import, or asks for a sample image
- **THEN** the commit completes with its cards stored, and the image request is answered with no image

#### Scenario: The commit's own request cancels it
- **GIVEN** a package commit in progress, not yet in its transaction
- **WHEN** a cancel bringing that commit's cancel token arrives
- **THEN** the commit is refused as cancelled and nothing from it is stored

### Requirement: Imported lapses count toward leech status
A card imported with review history SHALL carry the lapses of its replayed history, and SHALL be a leech when those
lapses reach the leech threshold, as for lapses rated in the app.

#### Scenario: History with relearning lapses
- **GIVEN** a package card whose history has it forgotten in review (rated Again) as many times as the leech threshold
- **WHEN** it is committed with history on in self-marked mode
- **THEN** the card's lapses equal those Again ratings and it is shown as a leech

### Requirement: Import announcements never lost
Each import summary that finishes away from the Library SHALL be announced, including one identical to an earlier
summary. The Library's restore notice SHALL be announced without replacing an import summary announced on the same
visit, and SHALL be announced only once per notice, not on every Library visit.

#### Scenario: Two identical summaries
- **GIVEN** two imports with identical summaries finishing while the user is away from the Library
- **WHEN** each finishes
- **THEN** each is announced

#### Scenario: Restore notice after an import summary
- **GIVEN** an import summary was announced while the user was on another screen, and a restore notice is pending
- **WHEN** the user goes to the Library and the restore notice is announced
- **THEN** the import summary's announcement is still in the announcement region alongside the restore notice

#### Scenario: Second Library visit
- **GIVEN** the restore notice was announced on a Library visit
- **WHEN** the user leaves the Library and comes back while the notice still shows
- **THEN** it is not announced again

### Requirement: Package closed by a sample image read
When reading a sample image closes the open package (its time limit passed), the panel SHALL show the closed state
with the reason at once, even if a re-plan was started since. It SHALL NOT do so for a package it no longer shows (a
newer one was opened, or the panel was cancelled or reset), nor while an import is committing, whose own result is
shown.

#### Scenario: Image read closes the package during a re-plan
- **GIVEN** a sample image read is pending and the user changes a field mapping, starting a re-plan
- **WHEN** the image read passes its time limit and closes the package
- **THEN** the panel shows the package closed with the reason, focus is on "Choose deck package…", and the re-plan's
  later answer changes nothing
