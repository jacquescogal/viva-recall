## ADDED Requirements

### Requirement: Committing a package import
The system SHALL commit a planned deck package (.apkg) import in one transaction, re-checked against the decks and
questions stored at commit time: it SHALL create the planned decks, one free card per planned note (no notes or
sibling cards), their tags and their suspension, queue generation per the import mode as the text import does, and
return the counts. Any failure SHALL leave no deck, card, note, tag or review-log entry from it.

#### Scenario: Planned cards committed
- **GIVEN** a planned import of two notes into a new nested deck 'Bio::Cells', one tagged 'ch4' and one suspended
- **WHEN** it is committed in manual mode
- **THEN** the decks Bio and Cells exist, two ready, manually marked free cards are in Cells with no note, one has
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
