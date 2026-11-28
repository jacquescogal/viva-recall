## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Short-answer warning
When any card to be imported, other than a multiple-choice card, has an answer of two words or fewer, the preview SHALL show how many. It SHALL also explain that auto-marking is likely to flag short answers, and that importing as manual suits them.

#### Scenario: Terse imported answers
- **WHEN** 140 of the cards to import have answers like "Mitochondria"
- **THEN** the preview shows "140 answers are 1–2 words. Auto-marking will likely flag them; importing as manual suits them better."

#### Scenario: Cloze cards not counted as short answers
- **WHEN** a file has one cloze row `The {{c1::nucleus}} holds DNA` and no other rows
- **THEN** the row is skipped as a cloze row and the preview shows no short-answer warning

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

## REMOVED Requirements

### Requirement: Cloze rows on import
**Reason**: Cloze cards are no longer supported (R-040); cloze rows are skipped and counted instead.
**Migration**: See "Cloze rows skipped".

### Requirement: Imported cloze cards follow the import mode
**Reason**: No cloze cards are imported any more (R-040).
**Migration**: None.

### Requirement: Import preview names no cloze notes
**Reason**: Replaced by "Cloze rows skipped", which counts cloze rows as skipped instead of importing them.
**Migration**: None.
