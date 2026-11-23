# card-import-export

## Purpose

Bringing cards in from CSV files and Anki's plain-text export, so people can switch to Viva Recall without retyping their decks, and taking question-and-answer pairs back out as CSV.

## Requirements

### Requirement: Accepted import files
The system SHALL accept a `.csv`, `.tsv` or `.txt` file of UTF-8 text, ignoring a leading byte-order mark. It SHALL refuse a file over 5 MB or with more than 5,000 data rows, with a message naming the limit, and import nothing.

#### Scenario: Excel CSV with a byte-order mark
- **WHEN** the user picks a CSV saved by Excel that begins with a UTF-8 byte-order mark and a `question,answer` header
- **THEN** the first column is recognised as `question`, not `﻿question`

#### Scenario: File too large
- **WHEN** the user picks a file with 6,200 rows
- **THEN** the import panel shows "This file has more than 5,000 rows. Split it and import each part." and no preview is offered

### Requirement: Delimited parsing
The system SHALL split rows and fields by the file's delimiter. It SHALL honour double-quoted fields, which may contain the delimiter, newlines and doubled quotes. The delimiter SHALL come from an Anki `#separator:` header when present, and otherwise be detected from among comma, semicolon and tab.

#### Scenario: Multi-line quoted answer
- **WHEN** a CSV row is `"What does a mitochondrion do?","Makes ATP.` followed by `Via respiration."` on the next line
- **THEN** it is read as one row whose answer contains both lines

#### Scenario: Semicolon-separated export
- **WHEN** a file uses `;` between fields and has no `#separator:` header
- **THEN** fields are split on `;`

### Requirement: Anki plain-text headers
The system SHALL read the header lines at the top of an Anki "Notes in Plain Text" export: `#separator`, `#html`, `#columns`, `#notetype column`, `#deck column`, `#tags column` and `#guid column`. It SHALL ignore other `#` header lines. Notetype, tags and GUID columns SHALL be treated as metadata, not as question or answer.

#### Scenario: Anki export with deck and notetype columns
- **WHEN** the file starts with `#separator:tab`, `#html:true`, `#notetype column:1` and `#deck column:2`, and a row is `Basic⇥Biology::Cells⇥What is ATP?⇥Energy currency`
- **THEN** the row maps to deck "Biology::Cells", question "What is ATP?" and answer "Energy currency"

### Requirement: Column mapping
The system SHALL map columns to question, answer and an optional deck. It SHALL guess the mapping from Anki headers, or from header names (case-insensitive `question`/`front`, `answer`/`back`, `deck`). Otherwise, the first two note columns are taken as question and answer. The user SHALL be able to change the mapping and whether the first row is a header, and the preview SHALL update.

#### Scenario: Header names recognised
- **WHEN** a CSV's first row is `Deck,Front,Back`
- **THEN** the first row is treated as a header and the columns map to deck, question and answer

#### Scenario: User remaps columns
- **WHEN** a headerless file's guess maps column 1 to question, and the user changes question to column 2 and answer to column 3
- **THEN** the preview is rebuilt with the new mapping

### Requirement: Cleaning fields to plain text
When the file is Anki `#html:true`, or a field contains HTML tags, the system SHALL:
- convert `<br>`, `</div>`, `</p>` and `</li>` to newlines
- strip other tags
- decode HTML entities
- remove `[sound:…]` references and `<img>` tags
- trim surrounding whitespace and collapse runs of blank lines

#### Scenario: Anki HTML answer
- **WHEN** an answer field is `Makes <b>ATP</b><br>via&nbsp;respiration [sound:atp.mp3]`
- **THEN** the imported answer is `Makes ATP` and `via respiration` on two lines

#### Scenario: Image removed from a question
- **WHEN** a question field is `Name this organelle <img src="mito.png">`
- **THEN** the question is imported as `Name this organelle` and the row is counted as having had media removed

### Requirement: Skipped rows
The system SHALL skip a row, counting it under its reason, when its cleaned question or answer is empty (`invalid`), or when it is a cloze note (`cloze`). A row is a cloze note when its notetype contains "cloze" or its question contains `{{c<number>::`. Row numbers of invalid rows SHALL be listed in the preview.

#### Scenario: Cloze note skipped
- **WHEN** a row's question is `The {{c1::nucleus}} holds DNA`
- **THEN** the row is not imported and the preview counts it under "cloze notes skipped"

#### Scenario: Question was only an image
- **WHEN** a row's question is only `<img src="x.png">`
- **THEN** the cleaned question is empty, and the row is skipped as invalid with its line number listed

### Requirement: Duplicate rows skipped
The system SHALL skip a row whose question, trimmed and compared case-insensitively with internal whitespace collapsed, matches a card already in its target deck or an earlier row in the file with the same target deck. Duplicates SHALL be counted in the preview.

#### Scenario: Re-importing the same file
- **WHEN** the user imports a file of 50 cards into "Biology" and then imports the same file again
- **THEN** the second preview shows 0 cards to import and 50 duplicates skipped

#### Scenario: Same question in different decks
- **WHEN** "What is ATP?" exists in "Biology" and a row puts "What is ATP?" in "Chemistry"
- **THEN** the row is imported into "Chemistry"

### Requirement: Deck resolution
A row's target deck SHALL be its deck column value when the mapping includes a deck column and the value is not blank. Otherwise it SHALL be the fallback deck the user chooses in the import panel with the deck picker, with creation enabled. Deck values SHALL match existing decks by the unique-name rule, and unmatched names SHALL become new decks. Anki `::` paths SHALL be kept whole as the deck name.

#### Scenario: Deck name differs only in case
- **WHEN** a row's deck is " biology " and a deck "Biology" exists
- **THEN** the row's target is "Biology" and no deck is created

#### Scenario: New Anki sub-deck
- **WHEN** a row's deck is "Biology::Cells" and no such deck exists
- **THEN** the preview lists "Biology::Cells" as a deck to be created

#### Scenario: Fallback needed but not chosen
- **WHEN** some rows have no deck value and no fallback deck is chosen
- **THEN** both import actions are disabled, and the panel asks the user to choose a deck for rows without one

### Requirement: Import preview
Before writing anything, the system SHALL show:
- the number of cards to be imported
- the number skipped, by reason (invalid, cloze, duplicate)
- the decks to be created
- the number of rows that had media removed
- the first few cards to be imported, as they will be saved

#### Scenario: Preview of a mixed Anki file
- **WHEN** a 312-row file has 289 basic notes, 23 cloze notes and 6 duplicates among the basic notes
- **THEN** the preview shows 283 cards to import, 23 cloze notes skipped and 6 duplicates skipped

### Requirement: Short-answer warning
When any card to be imported has an answer of two words or fewer, the preview SHALL show how many. It SHALL also explain that auto-marking is likely to flag short answers, and that importing as manual suits them.

#### Scenario: Terse Anki answers
- **WHEN** 140 of the cards to import have answers like "Mitochondria"
- **THEN** the preview shows "140 answers are 1–2 words. Auto-marking will likely flag them; importing as manual suits them better."

### Requirement: Two import modes
The preview SHALL offer **Import as manual** and **Import & generate checks**, and nothing SHALL be queued or written until the user picks one:
- **Manual**: each card is saved `ready` with manual marking on, scheduled, and studyable at once, with no checks generated.
- **Generate**: each card is saved `queued` and joins the background generation queue, like a newly written card.

#### Scenario: Import as manual
- **WHEN** the user imports 283 cards as manual
- **THEN** all 283 cards are `ready`, manually marked and due for study, and no generation requests are made

#### Scenario: Import and generate
- **WHEN** the user imports 283 cards choosing "Import & generate checks"
- **THEN** all 283 cards are `queued`, and the generation queue works through them at its usual concurrency

#### Scenario: Manual card switched to auto later
- **WHEN** the user turns manual marking off on a card imported as manual
- **THEN** the card is queued for check generation

### Requirement: Atomic import
The system SHALL write all imported cards and newly created decks in one transaction. If any write fails, nothing from the import SHALL remain. The system SHALL re-check duplicates and deck names when writing, so cards or decks added since the preview are respected.

#### Scenario: Write fails partway
- **WHEN** an error occurs while saving the 120th of 283 cards
- **THEN** no cards or decks from the import exist, and the panel shows the error with the preview still open

### Requirement: Export cards as CSV
The system SHALL export a given set of cards to a file the user names in a save dialog, as UTF-8 CSV with a `deck,question,answer` header and one row per card. Fields containing commas, quotes or newlines SHALL be quoted per RFC 4180. The exported file SHALL import back with the same decks, questions and answers.

#### Scenario: Round trip
- **WHEN** the user exports 40 cards from two decks, deletes those decks, and imports the exported file
- **THEN** the two decks are recreated with the same 40 questions and answers

#### Scenario: Cancel the save dialog
- **WHEN** the user cancels the save dialog
- **THEN** no file is written and no error is shown
