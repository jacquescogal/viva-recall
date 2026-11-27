## MODIFIED Requirements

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

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: Standard notes by template
**Reason**: Reverse cards are no longer supported (R-040); replaced by "Free cards from standard notes".
**Migration**: Nothing was imported under the old requirement yet.

### Requirement: Package field markup conversion
**Reason**: Its cloze gap scenario no longer applies now cloze notes are skipped; replaced by "Package field
conversion to formatting source", which keeps every other scenario.
**Migration**: None needed.

### Requirement: Package import duplicates
**Reason**: Cloze passages are no longer imported, so the passage check goes; replaced by "Duplicate package
questions".
**Migration**: None needed.

### Requirement: Cloze notes in a package import
**Reason**: Cloze cards are no longer supported (R-040); cloze notes are skipped instead.
**Migration**: See "Cloze notes skipped in a package import"; nothing was imported under the old requirement yet.
