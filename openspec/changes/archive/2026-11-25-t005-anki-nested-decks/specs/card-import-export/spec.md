# Spec Delta

## MODIFIED Requirements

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

### Requirement: Two import modes
The preview SHALL offer **Import as manual** and **Import & generate checks**, and nothing SHALL be queued or written until the user picks one. The modes apply to free-text rows; multiple-choice rows are saved `ready` in either mode:
- **Manual**: each free-text card is saved `ready` with manual marking on, scheduled, and studyable at once, with no checks generated.
- **Generate**: each free-text card is saved `queued` and joins the background generation queue, like a newly written card.

#### Scenario: Import as manual
- **WHEN** the user imports 283 cards as manual
- **THEN** all 283 cards are `ready`, manually marked and due for study, and no generation requests are made

#### Scenario: Import and generate
- **WHEN** the user imports 283 free-text cards choosing "Import & generate checks"
- **THEN** all 283 cards are `queued`, and the generation queue works through them at its usual concurrency

#### Scenario: Manual card switched to auto later
- **WHEN** the user turns manual marking off on a card imported as manual
- **THEN** the card is queued for check generation

### Requirement: Export cards as CSV
The system SHALL export a given set of cards to a file the user names in a save dialog, as UTF-8 CSV with a `deck,question,answer,options` header and one row per card. The deck cell SHALL hold the card's deck path, the names from the top-level deck down joined by `::`. Fields containing commas, quotes or newlines SHALL be quoted per RFC 4180. The exported file SHALL import back with the same decks, questions, answers and options.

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

## ADDED Requirements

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
