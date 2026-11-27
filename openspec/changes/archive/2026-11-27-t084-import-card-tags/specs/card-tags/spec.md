## ADDED Requirements

### Requirement: Tags on imported cards
When an import maps a tags column, each imported card SHALL get the tags in its row's tags cell, split on whitespace and cleaned by the tag rules. A tag that breaks a rule SHALL be dropped from that row, and tags beyond the per-card limit SHALL be dropped, keeping the first ones; the row itself SHALL still be imported. This SHALL hold in either import mode.

#### Scenario: Row tags kept
- **WHEN** a row's tags cell is `bio  Ch-4 ch-4` and the file is imported
- **THEN** the card's tags are `bio` and `Ch-4`

#### Scenario: Too-long tag dropped, row kept
- **WHEN** a row's tags cell holds `bio` and a 41-character tag
- **THEN** the card is imported tagged `bio` only

#### Scenario: More than 20 tags in a row
- **WHEN** a row's tags cell holds 22 different tags
- **THEN** the card is imported with the first 20 and the other 2 are counted as dropped

#### Scenario: Blank tags cell
- **WHEN** a row's tags cell is blank
- **THEN** the card is imported with no tags
