## MODIFIED Requirements

### Requirement: Filters persist across navigation
The Library's deck selection, search text, attention filter and "Show archived" toggle SHALL be kept while the app is open, so returning to the Library from a card, a repair, or another screen restores them. They SHALL reset when the app restarts.

#### Scenario: Back from a card
- **WHEN** the user filters to "Biology", searches "enzyme", opens a card and returns to the Library
- **THEN** the "Biology" selection and the "enzyme" search are still applied

#### Scenario: Show archived kept
- **WHEN** the user turns on "Show archived", opens a card and returns to the Library
- **THEN** "Show archived" is still on

## ADDED Requirements

### Requirement: Show archived toggle
The Library toolbar SHALL have a "Show archived" toggle, off by default. While it is off, effectively archived decks are not offered in the deck filter and their cards are not listed; inactive decks' cards are always listed. While it is on, archived decks are offered in the deck filter, their cards are listed (in the unfiltered view too), and each archived deck is marked archived in the deck filter and in the rows' deck column. Turning it off SHALL drop archived decks from the deck selection.

#### Scenario: Archived deck's cards shown
- **WHEN** "Physics" is archived, "Show archived" is on and the user selects "Physics" in the Library
- **THEN** Physics's cards are listed and "Physics" is marked archived

#### Scenario: Toggle off
- **WHEN** "Physics" is archived and "Show archived" is off
- **THEN** "Physics" is not offered in the deck filter and none of its cards are listed

#### Scenario: Turning it off drops archived decks from the selection
- **WHEN** "Show archived" is on, "Physics" (archived) and "Biology" are selected, and the user turns "Show archived" off
- **THEN** only "Biology" stays selected

### Requirement: Import into an archived deck
When an import adds cards to an effectively archived deck, the Library SHALL turn on "Show archived" so the imported cards are listed, and the import flash SHALL name the archived decks.

#### Scenario: Import into Physics while archived
- **WHEN** "Physics" is archived and the user imports 3 cards into "Physics"
- **THEN** the Library lists the 3 cards with "Show archived" on, and the flash reads "Imported 3 cards · … · Physics is archived"
