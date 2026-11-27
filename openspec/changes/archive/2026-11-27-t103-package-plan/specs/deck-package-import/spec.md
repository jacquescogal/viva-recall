## ADDED Requirements

### Requirement: Package import field mappings
The system SHALL plan a deck package (.apkg) import without changing any stored data, with one field mapping per
note type that the user can change. A standard note type's default maps its first field to the question and its
second to the answer. A cloze note type's default maps the field named Text (or the first field) to the passage and
the field named Extra or Back Extra (or none) to the extra.

#### Scenario: Default mappings
- **GIVEN** a package with a note type with fields Front and Back and a cloze note type with fields Text and Back Extra
- **WHEN** its import is planned
- **THEN** the first note type maps Front to the question and Back to the answer, the cloze note type maps Text to
  the passage and Back Extra to the extra, and nothing is stored

#### Scenario: Swapped mapping
- **GIVEN** a note type with fields Front and Back and two templates
- **WHEN** its import is planned with Back mapped to the question and Front to the answer
- **THEN** each note's first card asks the Back field and is answered by the Front field

### Requirement: Standard notes by template
The system SHALL plan a standard note with cards at the first and second template as one reverse note with two cards,
and a note with only the first template's card as one free card. Cards at the third or later template SHALL be
skipped and counted.

#### Scenario: Two templates make a reverse note
- **GIVEN** a note type with fields Front and Back and two templates, and a note with cards at both
- **WHEN** its import is planned
- **THEN** the note becomes one reverse note with two cards, front to back and back to front

#### Scenario: One template makes a free card
- **GIVEN** a note with a card at the first template only
- **WHEN** its import is planned
- **THEN** it becomes one free card asking its question field and answered by its answer field

#### Scenario: Further templates are skipped
- **GIVEN** a note with cards at the first, second and third templates
- **WHEN** its import is planned
- **THEN** it becomes a reverse note and the third card is counted as skipped for its template

### Requirement: Cloze notes in a package import
The system SHALL plan each note of a cloze note type as one cloze note, with the mapped passage and extra, whose gap
numbers are its package cards' ordinals plus one. The note SHALL make the cards cloze notes make when created in the
app. A note whose passage is not a valid cloze passage SHALL be skipped as invalid and counted.

#### Scenario: Cloze note with two gaps
- **GIVEN** a cloze note '{{c1::Paris}} is the capital of {{c2::France}}' with Extra 'Europe' and cards at ordinals 0
  and 1
- **WHEN** its import is planned
- **THEN** it becomes one cloze note with gaps 1 and 2 and extra 'Europe', and its package cards are matched to gaps 1
  and 2

#### Scenario: Invalid passage
- **GIVEN** a cloze note whose passage has no gaps
- **WHEN** its import is planned
- **THEN** it is skipped and counted as invalid

### Requirement: Package field markup conversion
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

#### Scenario: Cloze gap answers stay plain
- **GIVEN** a cloze field '{{c1::2*3 = $5}} in {{c2::snake_case}}'
- **WHEN** it is converted and its cards are made
- **THEN** the cards' answers are '2*3 = $5' and 'snake_case', with no escape characters

#### Scenario: Formatting that would not read back is dropped
- **GIVEN** a field with bold inside a word, 'H<b>2</b>O'
- **WHEN** it is converted
- **THEN** it becomes 'H2O' with no stray markers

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

### Requirement: Package import duplicates
The system SHALL skip, and count as duplicates, a standard note whose question (either card's, for a reverse note)
already exists in its target deck or earlier in the same package, and a cloze note whose passage does.

#### Scenario: Question already in the target deck
- **GIVEN** a target deck holding the question 'What is ATP?'
- **WHEN** a package note with the question 'What is ATP?' in that deck is planned
- **THEN** it is skipped and counted as a duplicate

#### Scenario: Passage already in the target deck
- **GIVEN** a target deck holding a cloze note with a passage
- **WHEN** a package cloze note with the same passage in that deck is planned
- **THEN** it is skipped and counted as a duplicate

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
- **GIVEN** a reverse note whose second card has two review log entries
- **WHEN** its import is planned
- **THEN** the planned second card carries the note's identifier, ordinal 1 and both entries, oldest first, and the
  first card carries none

### Requirement: Package import plan summary
The system SHALL give the preview the number of cards to import, note counts by kind, suspended cards, new decks,
distinct and dropped tags, image and sound counts, skipped notes and cards by reason, a summary per note type (its
fields, mapping, notes and cards planned) and sample notes. Every planned text SHALL read back through the formatting
parser as the converted text.

#### Scenario: Summary of a mixed package
- **GIVEN** a package with two standard notes, one cloze note and one note of a missing note type
- **WHEN** its import is planned
- **THEN** the summary counts the cards to import, the notes by kind, one note skipped for its missing note type, a
  summary per note type, and sample notes with their deck and tags
