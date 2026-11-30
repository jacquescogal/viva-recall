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
The system SHALL skip a row, counting it (`invalid`), when its cleaned question or answer is empty, or when it has options and its answer does not exactly match one option or its options break the multiple-choice option rules. Cloze rows are skipped and counted on their own (see "Cloze rows skipped"). Row numbers of invalid rows SHALL be listed in the preview.

#### Scenario: Cloze note skipped
- **WHEN** a row's question is `The {{c1::nucleus}} holds DNA`
- **THEN** the row is skipped as a cloze row, not counted as invalid, and no card is made from it

#### Scenario: Question was only an image
- **WHEN** a row's question is only `<img src="x.png">`
- **THEN** the cleaned question is empty, and the row is skipped as invalid with its line number listed

#### Scenario: Answer matches none of the options
- **WHEN** a row on line 3 has options Mars, Venus and Jupiter and answer "Saturn", and it is previewed
- **THEN** the row is counted as invalid and line 3 is listed

#### Scenario: Options break the option rules
- **WHEN** a row has a single option, or the same option twice, in its options cell
- **THEN** the row is counted as invalid with its line number listed

### Requirement: Duplicate rows skipped
The system SHALL skip a row whose question, trimmed and compared case-insensitively with internal whitespace collapsed, matches a card already in its target deck or an earlier row in the file with the same target deck. Duplicates SHALL be counted in the preview.

#### Scenario: Re-importing the same file
- **WHEN** the user imports a file of 50 cards into "Biology" and then imports the same file again
- **THEN** the second preview shows 0 cards to import and 50 duplicates skipped

#### Scenario: Same question in different decks
- **WHEN** "What is ATP?" exists in "Biology" and a row puts "What is ATP?" in "Chemistry"
- **THEN** the row is imported into "Chemistry"

### Requirement: Deck resolution
A row's target deck SHALL be its deck column value when the mapping includes a deck column and the value is not blank. Otherwise it SHALL be the fallback deck the user chooses in the import panel with the deck picker, with creation enabled. Deck values SHALL match existing decks, including archived ones, by the per-parent unique-name rule, and unmatched names SHALL become new decks. Anki `::` paths SHALL resolve to nested decks.

#### Scenario: Deck name differs only in case
- **WHEN** a row's deck is " biology " and a deck "Biology" exists
- **THEN** the row's target is "Biology" and no deck is created

#### Scenario: New Anki sub-deck
- **WHEN** there are no decks and a row's deck is "Biology::Cells"
- **THEN** the preview lists "Biology" and "Biology / Cells" as decks to be created, and the import creates "Cells" under a new top-level "Biology" and puts the card in "Cells"

#### Scenario: Fallback needed but not chosen
- **WHEN** some rows have no deck value and no fallback deck is chosen
- **THEN** both import actions are disabled, and the panel asks the user to choose a deck for rows without one

### Requirement: Short-answer warning
When any card to be imported, other than a multiple-choice card, has an answer of two words or fewer, the preview SHALL show how many. It SHALL also explain that auto-marking is likely to flag short answers, and that importing as self-marked suits them.

#### Scenario: Terse imported answers
- **WHEN** 140 of the cards to import have answers like "Mitochondria"
- **THEN** the preview shows "140 answers are 1–2 words. Auto-marking will likely flag them; importing as self-marked suits them better."

#### Scenario: Cloze cards not counted as short answers
- **WHEN** a file has one cloze row `The {{c1::nucleus}} holds DNA` and no other rows
- **THEN** the row is skipped as a cloze row and the preview shows no short-answer warning

### Requirement: Two import modes
The preview SHALL offer **Import as self-marked** and **Import & generate checks**, and nothing SHALL be queued or written until the user picks one. The modes apply to free-text rows; multiple-choice rows are saved `ready` in either mode:
- **Self-marked**: each free-text card is saved `ready` with self-marking on, scheduled, and studyable at once, with no checks generated.
- **Generate**: each free-text card is saved `queued` and joins the background generation queue, like a newly written card.

#### Scenario: Import as self-marked
- **WHEN** the user imports 283 cards as self-marked
- **THEN** all 283 cards are `ready`, self-marked and due for study, and no generation requests are made

#### Scenario: Import and generate
- **WHEN** the user imports 283 free-text cards choosing "Import & generate checks"
- **THEN** all 283 cards are `queued`, and the generation queue works through them at its usual concurrency

#### Scenario: Self-marked card switched to auto later
- **WHEN** the user turns self-marking off on a card imported as self-marked, then presses Regenerate checks
- **THEN** nothing is queued until Regenerate checks is pressed, which queues the card for check generation

### Requirement: Atomic import
The system SHALL write all imported cards, their tags and newly created decks in one transaction. If any write fails, nothing from the import SHALL remain. The system SHALL re-check duplicates and deck names when writing, so cards or decks added since the preview are respected.

#### Scenario: Write fails partway
- **WHEN** an error occurs while saving the 120th of 283 cards
- **THEN** no cards or decks from the import exist, and the panel shows the error with the preview still open

#### Scenario: Tags written with the cards
- **WHEN** a CSV with a `Tags` header column is imported, as self-marked or generating checks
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

### Requirement: Anki deck paths
A deck value SHALL be split on `::` into levels, each trimmed, with empty levels ignored. The first level SHALL match among top-level decks and each later level among the previous level's subdecks. The first level with no match, and every level after it, SHALL become new decks, each nested under the previous level. The preview SHALL list each deck to be created by its full path, parents first.

#### Scenario: Anki sub-deck under an existing deck
- **WHEN** "Biology" exists and a row's deck is "biology :: Cells"
- **THEN** only "Cells" is created, under the existing "Biology", and the preview lists it as "Biology / Cells"

#### Scenario: Deep path matching existing levels
- **WHEN** "Biology / Cells" exists and a row's deck is "Biology::cells::Organelles"
- **THEN** only "Organelles" is created, under the existing "Cells"

#### Scenario: Archived parent reused
- **WHEN** "Biology" is archived and a row's deck is "Biology::Cells"
- **THEN** "Cells" is created under the archived "Biology", and no second "Biology" is created

### Requirement: Flat Anki decks converted on upgrade
Upgrading the database SHALL turn each deck whose name contains `::` into nested decks, resolving the path from the deck's own parent by the same level rules as import. If no deck exists at that place, the deck SHALL move there under its last level's name, keeping its state, subdecks and cards. Otherwise its cards and subdecks SHALL be merged into the existing deck and it SHALL be removed. Cards SHALL keep their full history; only their deck changes.

#### Scenario: Flat deck becomes nested
- **WHEN** the database has a flat deck "Biology::Cells" holding 5 cards and no "Biology" deck, and it is upgraded
- **THEN** "Cells" exists under a new top-level "Biology", holding those 5 cards with their marks, reviews and schedules unchanged

#### Scenario: Flat deck merged into an existing nested deck
- **WHEN** the database has "Biology / Cells" with 2 cards and a flat deck "biology :: cells" with 5 cards, and it is upgraded
- **THEN** "Biology / Cells" holds all 7 cards with their history unchanged, and the flat deck no longer exists

#### Scenario: Flat deck with subdecks
- **WHEN** a flat deck "Biology::Cells" has a subdeck "Organelles", and the database is upgraded
- **THEN** "Organelles" is under "Biology / Cells" with its cards

#### Scenario: Deep flat deck
- **WHEN** the database has a flat deck "A::B::C" and a top-level "A", and it is upgraded
- **THEN** "B" is created under the existing "A", and the deck becomes "C" under "B"

### Requirement: Flat deck upgrade touches only decks and cards
Converting flat Anki decks on upgrade SHALL change only deck rows and the deck assignment of cards. Rows in any other table SHALL be left unchanged. A deck name ending in `::` SHALL resolve by the same level rules, so its empty last level is ignored.

#### Scenario: Other tables untouched
- **WHEN** the database has another table with rows referring to a flat deck that is merged on upgrade
- **THEN** that table's rows are unchanged

#### Scenario: Trailing separator merges into the sibling
- **WHEN** the database has top-level decks "Ratio" and "Ratio::", each with cards, and it is upgraded
- **THEN** "Ratio::" no longer exists and "Ratio" holds both decks' cards

### Requirement: Text import preview
Before writing anything, the system SHALL show the number of cards to be imported, the number of rows skipped by reason (invalid, duplicate, cloze), the number of reverse cards skipped, the decks to be created, the number of rows that had media removed, when a tags column is mapped the number of distinct tags to be imported and of tags dropped for breaking the tag rules, and the first few cards to be imported, as they will be saved, with their tags.

#### Scenario: Preview with duplicates
- **WHEN** a 295-row file has 289 basic notes and 6 duplicates among them
- **THEN** the preview shows 283 cards to import and 6 duplicates skipped

#### Scenario: Preview of a plain-text note export with tags
- **WHEN** a plain-text note export whose header lines name a tags column holding `bio ch-4` is previewed
- **THEN** the mapping uses that column for tags, the preview counts 2 distinct tags, and the sample shows the card's tags `bio` and `ch-4`

#### Scenario: Dropped tags counted
- **WHEN** a file's tags cells hold one tag longer than 40 characters among valid tags
- **THEN** the preview shows that 1 tag was dropped, and the valid tags are still counted

### Requirement: Cloze rows skipped
The text import SHALL skip, and count, every cloze row: its notetype contains "cloze", or its question or answer contains `{{c<number>::`. No card SHALL be made from it. The preview SHALL show the count with the reason that cloze cards are not supported, and SHALL name no other app. A cloze row SHALL not also count as invalid or duplicate.

#### Scenario: Gap markup without a notetype column
- **WHEN** a CSV file without a notetype column has a row whose question is `Name the {{c2::bone}}`, and another whose answer is `The {{c1::femur}}`
- **THEN** both rows are counted as skipped cloze rows and no card is made from them

#### Scenario: Malformed cloze row
- **WHEN** a row's notetype is "Cloze" and its question is `The {{c1::nucleus holds DNA`
- **THEN** it is counted as a skipped cloze row, not as invalid, and its line is not listed as invalid

#### Scenario: Preview of a mixed file
- **WHEN** a 312-row file has 289 basic notes, 23 cloze notes and 6 duplicates among the basic notes
- **THEN** the preview shows 283 cards to import, 6 duplicates skipped and 23 cloze rows skipped as not supported

### Requirement: Reverse cards of imported rows skipped
A row of a reversed-card note type (its notetype contains "(and reversed card)" or "(optional reversed card)", ignoring case) SHALL import like any row, as one front-to-back free card. Its reverse card SHALL not be imported; the preview SHALL count it as "N reverse cards skipped: reverse cards aren't supported". Other notetypes containing "revers" SHALL not count. A row skipped as invalid or duplicate SHALL count no reverse card.

#### Scenario: Plain, cloze and reversed-card rows
- **GIVEN** a plain-text note export with a notetype column holding 2 "Basic" rows, 1 "Cloze" row and 1 "Basic (and reversed card)" row with front "Mitochondria" and back "Powerhouse of the cell"
- **WHEN** it is previewed and imported
- **THEN** the preview shows 3 cards to import, 1 cloze row skipped and 1 reverse card skipped as not supported, and the import creates the 2 basic cards and one card asking "Mitochondria" with answer "Powerhouse of the cell", and no card asking "Powerhouse of the cell"

#### Scenario: Optional reversed card
- **WHEN** a "Basic (optional reversed card)" row is imported
- **THEN** it becomes one front-to-back card and one reverse card is counted as skipped

#### Scenario: A name that only contains "revers"
- **WHEN** a row's notetype is "Irreversible reactions"
- **THEN** it is imported as an ordinary card and no reverse card is counted

### Requirement: Export writes only standalone cards
A CSV export SHALL write one row per exported free-text or multiple-choice card. It SHALL never write a cloze passage or a reverse pair, since no such card exists after the upgrade.

#### Scenario: Export after the upgrade
- **GIVEN** a database upgraded from one holding a cloze card, a reverse pair and two free cards
- **WHEN** every card is exported
- **THEN** the file holds the header and exactly the two free cards' rows

### Requirement: Deck paths for deeply nested decks
Building deck paths (for an import plan's deck matching and for CSV export) SHALL take time linear in the number of
decks, however deeply they are nested. A missing parent or a parent cycle SHALL still end a deck's path.

#### Scenario: Deep chain
- **GIVEN** a chain of 20,000 nested decks
- **WHEN** an import is planned
- **THEN** deck paths are built in under a second, the deepest deck's path names all 20,000 levels

#### Scenario: Parent cycle
- **GIVEN** decks whose parents form a cycle
- **WHEN** their paths are built
- **THEN** each path stops before it repeats a deck
