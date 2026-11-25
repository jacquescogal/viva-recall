## MODIFIED Requirements

### Requirement: Library card list
The Library content pane SHALL show one table of cards with each card's question, deck, and status. Its toolbar SHALL hold a keyword search box, a "Needs attention only" filter and a "Show archived" toggle; decks are chosen in the deck navigation panel. The pane header SHALL hold Import, Export and the current deck's actions, but no "Manage decks" button; Import and each deck action open inline, one at a time. With no cards at all, the table SHALL offer Import alongside writing cards.

#### Scenario: Cards from several decks
- **WHEN** "All decks" is selected and cards exist in "Biology" and "Chemistry"
- **THEN** the table lists cards from both decks and each row shows its deck name

#### Scenario: No deck picker in the toolbar
- **WHEN** the Library is open
- **THEN** the toolbar has no deck filter and the deck navigation panel lists the decks

#### Scenario: One header panel at a time
- **WHEN** a deck's Rename form is open in the header and the user clicks Import
- **THEN** the Rename form closes and the import panel opens

#### Scenario: Empty library
- **WHEN** no cards exist
- **THEN** the table says there are no cards yet and offers Write cards and Import

## ADDED Requirements

### Requirement: Import into the current deck
When a deck is current, the import panel SHALL start with that deck chosen as the deck for imported cards that name no deck. With "All decks" current, no deck SHALL be preselected.

#### Scenario: Import with B current
- **WHEN** "B" is the current deck and the user chooses a file to import
- **THEN** the import preview's deck for the cards defaults to "B"

#### Scenario: Import with All decks current
- **WHEN** "All decks" is current and the user chooses a file without a deck column
- **THEN** no deck is preselected and the preview asks the user to choose one
