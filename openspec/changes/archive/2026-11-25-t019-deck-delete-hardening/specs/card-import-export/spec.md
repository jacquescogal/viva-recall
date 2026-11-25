## ADDED Requirements

### Requirement: Flat deck upgrade touches only decks and cards
Converting flat Anki decks on upgrade SHALL change only deck rows and the deck assignment of cards. Rows in any other table SHALL be left unchanged. A deck name ending in `::` SHALL resolve by the same level rules, so its empty last level is ignored.

#### Scenario: Other tables untouched
- **WHEN** the database has another table with rows referring to a flat deck that is merged on upgrade
- **THEN** that table's rows are unchanged

#### Scenario: Trailing separator merges into the sibling
- **WHEN** the database has top-level decks "Ratio" and "Ratio::", each with cards, and it is upgraded
- **THEN** "Ratio::" no longer exists and "Ratio" holds both decks' cards
