## ADDED Requirements

### Requirement: Text import preview
Before writing anything, the system SHALL show the number of cards to be imported, the number skipped by reason (invalid, duplicate), the decks to be created, the number of rows that had media removed, when a tags column is mapped the number of distinct tags to be imported and of tags dropped for breaking the tag rules, and the first few cards to be imported, as they will be saved, with their tags.

#### Scenario: Preview with duplicates
- **WHEN** a 295-row file has 289 basic notes and 6 duplicates among them
- **THEN** the preview shows 283 cards to import and 6 duplicates skipped

#### Scenario: Preview of a plain-text note export with tags
- **WHEN** a plain-text note export whose header lines name a tags column holding `bio ch-4` is previewed
- **THEN** the mapping uses that column for tags, the preview counts 2 distinct tags, and the sample shows the card's tags `bio` and `ch-4`

#### Scenario: Dropped tags counted
- **WHEN** a file's tags cells hold one tag longer than 40 characters among valid tags
- **THEN** the preview shows that 1 tag was dropped, and the valid tags are still counted

### Requirement: Import preview names no cloze notes
The text import preview SHALL NOT name cloze notes or the cards they make: its card count SHALL be the total of cards to import, and its sample SHALL mark no row as a cloze note.

#### Scenario: Preview of a mixed file
- **WHEN** a 312-row file has 289 basic notes, 23 cloze notes with one gap number each and 6 duplicates among the basic notes
- **THEN** the preview shows 306 cards to import without naming cloze notes, and 6 duplicates skipped

## REMOVED Requirements

### Requirement: Import preview
**Reason**: Replaced by "Text import preview", which no longer reports cloze notes among the cards to import (R-040).
**Migration**: None.
