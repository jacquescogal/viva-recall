## MODIFIED Requirements

### Requirement: Column mapping
The system SHALL map columns to question, answer, and optional deck, options and tags columns. It SHALL guess the mapping from Anki headers, or from header names (case-insensitive `question`/`front`, `answer`/`back`, `deck`, `options`, `tags`). Otherwise, the first two note columns are taken as question and answer, with no deck or options column. The user SHALL be able to change the mapping and whether the first row is a header, and the preview SHALL update.

#### Scenario: Header names recognised
- **WHEN** a CSV's first row is `Deck,Front,Back`
- **THEN** the first row is treated as a header and the columns map to deck, question and answer, with no options column

#### Scenario: Options header recognised
- **WHEN** a CSV's first row is `deck,question,answer,options`
- **THEN** the fourth column is mapped as the options column

#### Scenario: User remaps columns
- **WHEN** a headerless file's guess maps column 1 to question, and the user changes question to column 2 and answer to column 3
- **THEN** the preview is rebuilt with the new mapping

#### Scenario: File without an options column
- **WHEN** a file with no options column is imported
- **THEN** its rows are planned, counted and saved exactly as before options were supported

#### Scenario: Tags header recognised
- **WHEN** a CSV's first row is `Question,Answer,Tags`
- **THEN** the third column is mapped as the tags column

#### Scenario: Tags column named by a plain-text note export
- **WHEN** a plain-text note export's header lines include `#tags column:3`
- **THEN** the third column is mapped as the tags column and is no longer marked as metadata

#### Scenario: Tags column changed from the keyboard
- **WHEN** the user moves focus with Tab to the Tags column choice in the import panel and picks another column with the keyboard alone
- **THEN** the preview is rebuilt with that tags column, focus stays on the Tags choice, and the panel's Tab order is the same as before

### Requirement: Import preview
Before writing anything, the system SHALL show:
- the number of cards to be imported
- the number skipped, by reason (invalid, cloze, duplicate)
- the decks to be created
- the number of rows that had media removed
- when a tags column is mapped, the number of distinct tags to be imported and the number of tags dropped for breaking the tag rules
- the first few cards to be imported, as they will be saved, with their tags

#### Scenario: Preview of a mixed Anki file
- **WHEN** a 312-row file has 289 basic notes, 23 cloze notes and 6 duplicates among the basic notes
- **THEN** the preview shows 283 cards to import, 23 cloze notes skipped and 6 duplicates skipped

#### Scenario: Preview of a plain-text note export with tags
- **WHEN** a plain-text note export whose header lines name a tags column holding `bio ch-4` is previewed
- **THEN** the mapping uses that column for tags, the preview counts 2 distinct tags, and the sample shows the card's tags `bio` and `ch-4`

#### Scenario: Dropped tags counted
- **WHEN** a file's tags cells hold one tag longer than 40 characters among valid tags
- **THEN** the preview shows that 1 tag was dropped, and the valid tags are still counted

### Requirement: Atomic import
The system SHALL write all imported cards, their tags and newly created decks in one transaction. If any write fails, nothing from the import SHALL remain. The system SHALL re-check duplicates and deck names when writing, so cards or decks added since the preview are respected.

#### Scenario: Write fails partway
- **WHEN** an error occurs while saving the 120th of 283 cards
- **THEN** no cards or decks from the import exist, and the panel shows the error with the preview still open

#### Scenario: Tags written with the cards
- **WHEN** a CSV with a `Tags` header column is imported, as manual or generating checks
- **THEN** each card has its row's tags, and a failure while saving leaves neither cards nor tags from the import

### Requirement: Export cards as CSV
The system SHALL export a given set of cards to a file the user names in a save dialog, as UTF-8 CSV with a `deck,question,answer,options` header, plus `tags` when any card has tags, and one row per card. The deck cell SHALL hold the card's deck path, the names from the top-level deck down joined by `::`. Fields containing commas, quotes or newlines SHALL be quoted per RFC 4180. The file SHALL import back with the same decks, questions, answers, options and tags.

#### Scenario: Round trip
- **WHEN** the user exports 40 cards from two decks, deletes those decks, and imports the exported file
- **THEN** the two decks are recreated with the same 40 questions and answers

#### Scenario: Nested deck exported as a path
- **WHEN** a card in "Biology / Cells" is exported
- **THEN** its deck cell reads `Biology::Cells`

#### Scenario: Nested round trip
- **WHEN** cards from "Biology / Cells" are exported, the decks are deleted, and the file is imported
- **THEN** "Cells" is recreated under "Biology" holding those cards

#### Scenario: Cancel the save dialog
- **WHEN** the user cancels the save dialog
- **THEN** no file is written and no error is shown

#### Scenario: Tags exported space-separated
- **WHEN** cards are exported and one is tagged `Ch-4` and `formula`
- **THEN** the header ends with a `tags` column, that card's tags cell reads `Ch-4 formula`, and untagged cards have an empty tags cell

#### Scenario: Untagged export has no tags column
- **WHEN** cards none of which has tags are exported
- **THEN** the header is `deck,question,answer,options`

#### Scenario: Tagged round trip
- **WHEN** cards with tags are exported as CSV and the file is imported into an empty database
- **THEN** the cards come back with the same tags
