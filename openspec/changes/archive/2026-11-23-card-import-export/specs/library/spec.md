# Spec Delta

## MODIFIED Requirements

### Requirement: Library card list
The Library SHALL show one table of cards with each card's question, deck, and status. Above it a toolbar SHALL hold a multi-select deck picker, a keyword search box, and a "Needs attention only" filter. An empty deck selection SHALL mean all decks. The Library header SHALL hold Import, Export and Manage decks controls; Import and Manage decks open inline panels, and only one panel SHALL be open at a time. When there are no cards at all, the table SHALL offer Import alongside writing cards.

#### Scenario: Cards from several decks
- **WHEN** the user selects "Biology" and "Chemistry"
- **THEN** the table lists cards from both decks and each row shows its deck name

#### Scenario: One header panel at a time
- **WHEN** the Manage decks panel is open and the user clicks Import
- **THEN** the Manage decks panel closes and the import panel opens

#### Scenario: Empty library
- **WHEN** no cards exist
- **THEN** the table says there are no cards yet and offers Write cards and Import

### Requirement: Flash message
The Library SHALL show a dismissible one-line message when another screen sends the user there with one, such as after a repair is applied, and after an import or export completes.

#### Scenario: Arrive after repair
- **WHEN** the user is sent to the Library after applying "Correct the answer"
- **THEN** the Library shows "Applied: Correct the answer · new checks are being generated" until dismissed or the user navigates away

#### Scenario: After an import
- **WHEN** the user imports 283 cards choosing "Import & generate checks"
- **THEN** the import panel closes and the Library shows "Imported 283 cards · checks are being generated" until dismissed or the user navigates away

#### Scenario: After an export
- **WHEN** the user exports 12 cards and saves the file
- **THEN** the Library shows "Exported 12 cards"; if the user cancels the save dialog, no message is shown

## ADDED Requirements

### Requirement: Export the shown cards
The Library header's Export control SHALL export exactly the cards the table is showing under the current deck, search and attention filters, and SHALL name that count, e.g. "Export 312 cards…". It SHALL be disabled when no cards are shown.

#### Scenario: Export a filtered view
- **WHEN** the user filters to "Biology", searches "enzyme", and 12 cards are shown
- **THEN** the control reads "Export 12 cards…" and the saved file contains those 12 cards

#### Scenario: Nothing shown
- **WHEN** the filters match no cards
- **THEN** the Export control is disabled

### Requirement: Show imported decks after an import
After an import, the Library SHALL set its deck selection to the decks that received cards, and clear the search text and the attention filter, so the table lists the imported cards with their statuses updating live.

#### Scenario: Import into two decks
- **WHEN** an import adds cards to "Biology::Cells" and "Chemistry" while the Library was filtered to "Physics" with search "force"
- **THEN** the deck selection becomes "Biology::Cells" and "Chemistry", and the search box is empty
