## MODIFIED Requirements

### Requirement: Skipped rows
The system SHALL skip a row, counting it (`invalid`), when its cleaned question or answer is empty, or when it has options and its answer does not exactly match one option or its options break the multiple-choice option rules. A cloze row (see "Cloze rows on import") is not skipped for being a cloze note. Row numbers of invalid rows SHALL be listed in the preview.

#### Scenario: Cloze note skipped
- **WHEN** a row's question is `The {{c1::nucleus}} holds DNA`
- **THEN** the row is no longer skipped: it is planned as a cloze note, and the preview counts no rows as skipped

#### Scenario: Question was only an image
- **WHEN** a row's question is only `<img src="x.png">`
- **THEN** the cleaned question is empty, and the row is skipped as invalid with its line number listed

#### Scenario: Answer matches none of the options
- **WHEN** a row on line 3 has options Mars, Venus and Jupiter and answer "Saturn", and it is previewed
- **THEN** the row is counted as invalid and line 3 is listed

#### Scenario: Options break the option rules
- **WHEN** a row has a single option, or the same option twice, in its options cell
- **THEN** the row is counted as invalid with its line number listed

### Requirement: Import preview
Before writing anything, the system SHALL show:
- the number of cards to be imported, with the cloze notes among them and the cards those notes make
- the number skipped, by reason (invalid, duplicate)
- the decks to be created
- the number of rows that had media removed
- when a tags column is mapped, the number of distinct tags to be imported and the number of tags dropped for breaking the tag rules
- the first few cards to be imported, as they will be saved, with their tags

#### Scenario: Preview of a mixed Anki file
- **WHEN** a 312-row file has 289 basic notes, 23 cloze notes with one gap number each and 6 duplicates among the basic notes
- **THEN** the preview shows 306 cards to import, made of 283 cards and 23 cloze notes making 23 cards, and 6 duplicates skipped

#### Scenario: Preview of a plain-text note export with tags
- **WHEN** a plain-text note export whose header lines name a tags column holding `bio ch-4` is previewed
- **THEN** the mapping uses that column for tags, the preview counts 2 distinct tags, and the sample shows the card's tags `bio` and `ch-4`

#### Scenario: Dropped tags counted
- **WHEN** a file's tags cells hold one tag longer than 40 characters among valid tags
- **THEN** the preview shows that 1 tag was dropped, and the valid tags are still counted

### Requirement: Short-answer warning
When any card to be imported, other than a multiple-choice or cloze card, has an answer of two words or fewer, the preview SHALL show how many. It SHALL also explain that auto-marking is likely to flag short answers, and that importing as manual suits them.

#### Scenario: Terse Anki answers
- **WHEN** 140 of the cards to import have answers like "Mitochondria"
- **THEN** the preview shows "140 answers are 1–2 words. Auto-marking will likely flag them; importing as manual suits them better."

#### Scenario: Cloze cards not counted as short answers
- **WHEN** a file has one cloze row `The {{c1::nucleus}} holds DNA` and no other rows
- **THEN** the preview shows no short-answer warning

## ADDED Requirements

### Requirement: Cloze rows on import
A row whose notetype contains "cloze", or whose question contains `{{c<number>::`, SHALL import as a cloze note: the cleaned question, with its gap markup kept, is the passage; the answer field is the extra (may be blank); its tags apply to each card. A passage that breaks the cloze passage rules SHALL count as invalid with its line. A passage matching a cloze note with a card in the target deck, or an earlier cloze row there, SHALL count as a duplicate.

#### Scenario: Cloze notes previewed
- **WHEN** a plain-text note export with 2 cloze rows (3 gap numbers in total) and 1 basic row is previewed
- **THEN** the preview reports 2 cloze notes making 3 cards plus 1 card, and no row is skipped

#### Scenario: Extra and tags kept
- **WHEN** a cloze row whose answer field is "See chapter 2" and whose tags are "bio" is imported
- **THEN** each of its cards has tag "bio", and the note's extra is "See chapter 2"

#### Scenario: Unclosed gap
- **WHEN** a cloze row on line 4 has the passage `The {{c1::nucleus holds DNA` and is previewed
- **THEN** the row is counted as invalid and line 4 is listed

#### Scenario: Passage already in the target deck
- **WHEN** a deck holds cards of a cloze note with passage `The {{c1::nucleus}} holds DNA` and a row puts the same passage in that deck
- **THEN** the row is counted as a duplicate and not imported

### Requirement: Imported cloze cards follow the import mode
Each imported cloze note SHALL save one card per gap number sharing the note, written in the import's transaction. In generate mode each card SHALL be `queued` for check generation; in manual mode each card SHALL be saved `ready` with manual marking on and scheduled.

#### Scenario: Generate mode
- **WHEN** the file with 2 cloze rows (3 gap numbers) and 1 basic row is imported with "Import & generate checks"
- **THEN** 4 cards exist, the 3 cloze cards belong to their rows' 2 notes, and all 4 are queued

#### Scenario: Manual mode
- **WHEN** the same file is imported as manual
- **THEN** all 4 cards are `ready`, manually marked and scheduled, and no generation is queued
