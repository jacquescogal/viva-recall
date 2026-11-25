## ADDED Requirements

### Requirement: Multiple-choice rows on import
A row whose mapped options cell is not blank SHALL be imported as a multiple-choice card. Its options SHALL be the cell's lines in order, each cleaned like other fields, with blank lines ignored. The correct option SHALL be the one whose text exactly equals the row's cleaned answer, and the options SHALL follow the multiple-choice option rules. A row with a blank or unmapped options cell SHALL be imported as a free-text card as before.

#### Scenario: Preview shows the options
- **WHEN** a multiple-choice row is among the first cards to import
- **THEN** the preview sample shows its options alongside the question and answer

### Requirement: Imported multiple-choice cards are ready
An imported multiple-choice card SHALL be saved `ready` and due now, and SHALL NOT enter the generation queue, whichever import mode is chosen.

#### Scenario: Exported multiple-choice card imported into an empty database
- **WHEN** a file exported with a multiple-choice card "Which planet is largest?" with options Mars, Venus and Jupiter, Jupiter correct, is imported into an empty database
- **THEN** a multiple-choice card is created with options Mars, Venus and Jupiter in that order, Jupiter correct, status `ready`, due now, and no generation job exists for it

#### Scenario: Multiple-choice row in a generate import
- **WHEN** a file with one free-text row and one multiple-choice row is imported choosing "Import & generate checks"
- **THEN** only the free-text card is queued for generation, and the multiple-choice card is `ready`

### Requirement: Options column in CSV export
Each exported row SHALL have an `options` cell. For a multiple-choice card it SHALL hold the options in order separated by newlines, and the row's answer cell SHALL hold the correct option's text. For a free-text card it SHALL be empty.

#### Scenario: Multiple-choice card exported
- **WHEN** a multiple-choice card with options Mars, Venus and Jupiter, Jupiter correct, is exported
- **THEN** its row's options cell is `Mars`, `Venus` and `Jupiter` on separate lines and its answer cell is `Jupiter`

#### Scenario: Free-text card exported
- **WHEN** a free-text card is exported
- **THEN** its row's options cell is empty

## MODIFIED Requirements

### Requirement: Column mapping
The system SHALL map columns to question, answer, an optional deck and an optional options column. It SHALL guess the mapping from Anki headers, or from header names (case-insensitive `question`/`front`, `answer`/`back`, `deck`, `options`). Otherwise, the first two note columns are taken as question and answer, with no deck or options column. The user SHALL be able to change the mapping and whether the first row is a header, and the preview SHALL update.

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

### Requirement: Skipped rows
The system SHALL skip a row, counting it under its reason, when it is a cloze note (`cloze`), or (`invalid`) when its cleaned question or answer is empty, or when it has options and its answer does not exactly match one option or its options break the multiple-choice option rules. A row is a cloze note when its notetype contains "cloze" or its question contains `{{c<number>::`. Row numbers of invalid rows SHALL be listed in the preview.

#### Scenario: Cloze note skipped
- **WHEN** a row's question is `The {{c1::nucleus}} holds DNA`
- **THEN** the row is not imported and the preview counts it under "cloze notes skipped"

#### Scenario: Question was only an image
- **WHEN** a row's question is only `<img src="x.png">`
- **THEN** the cleaned question is empty, and the row is skipped as invalid with its line number listed

#### Scenario: Answer matches none of the options
- **WHEN** a row on line 3 has options Mars, Venus and Jupiter and answer "Saturn", and it is previewed
- **THEN** the row is counted as invalid and line 3 is listed

#### Scenario: Options break the option rules
- **WHEN** a row has a single option, or the same option twice, in its options cell
- **THEN** the row is counted as invalid with its line number listed

### Requirement: Two import modes
The preview SHALL offer **Import as manual** and **Import & generate checks**, and nothing SHALL be queued or written until the user picks one. The modes apply to free-text rows; multiple-choice rows are saved `ready` in either mode:
- **Manual**: each free-text card is saved `ready` with manual marking on, scheduled, and studyable at once, with no checks generated.
- **Generate**: each free-text card is saved `queued` and joins the background generation queue, like a newly written card.

#### Scenario: Import as manual
- **WHEN** the user imports 283 cards as manual
- **THEN** all 283 cards are `ready`, manually marked and due for study, and no generation requests are made

#### Scenario: Import and generate
- **WHEN** the user imports 283 cards choosing "Import & generate checks"
- **THEN** all 283 cards are `queued`, and the generation queue works through them at its usual concurrency

#### Scenario: Manual card switched to auto later
- **WHEN** the user turns manual marking off on a card imported as manual
- **THEN** the card is queued for check generation

### Requirement: Export cards as CSV
The system SHALL export a given set of cards to a file the user names in a save dialog, as UTF-8 CSV with a `deck,question,answer,options` header and one row per card. Fields containing commas, quotes or newlines SHALL be quoted per RFC 4180. The exported file SHALL import back with the same decks, questions, answers and options.

#### Scenario: Round trip
- **WHEN** the user exports 40 cards from two decks, deletes those decks, and imports the exported file
- **THEN** the two decks are recreated with the same 40 questions and answers

#### Scenario: Cancel the save dialog
- **WHEN** the user cancels the save dialog
- **THEN** no file is written and no error is shown
