# library

## Purpose

The Library card list: multi-deck filtering, keyword search, the attention filter, and filters that persist across navigation.

## Requirements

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

### Requirement: Keyword search
The search box SHALL filter cards whose question or answer contains every whitespace-separated term in the query, case-insensitively. It SHALL combine with the deck and attention filters.

#### Scenario: Multi-term search
- **WHEN** the user searches "rate inflation"
- **THEN** only cards whose question or answer contains both "rate" and "inflation" are shown

#### Scenario: No matches
- **WHEN** no card matches the filters
- **THEN** the table shows "No cards match" with a control to clear the filters

### Requirement: Attention filter
When any shown card needs attention, the Library SHALL show the count of such cards. Turning on "Needs attention only" SHALL limit the table to `needs_attention` and `failed` cards.

#### Scenario: Filter to flagged cards
- **WHEN** two cards need attention and the user turns on "Needs attention only"
- **THEN** only those two cards are listed

### Requirement: Filters persist across navigation
The Library's deck selection, search text and attention filter SHALL be kept while the app is open, so returning to the Library from a card, a repair, or another screen restores them. They SHALL reset when the app restarts.

#### Scenario: Back from a card
- **WHEN** the user filters to "Biology", searches "enzyme", opens a card and returns to the Library
- **THEN** the "Biology" selection and the "enzyme" search are still applied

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

### Requirement: Deck filter includes subdecks
The Library deck filter SHALL list the cards of every selected deck and of all decks below it, at any depth, and each row SHALL show its deck's full path. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and the Library is filtered to A
- **THEN** cards from A and B are listed and each row shows its deck's full path, e.g. "A / B"

#### Scenario: Export a parent deck
- **WHEN** the Library is filtered to A, which has 2 cards of its own and 3 in subdeck B
- **THEN** the Export control reads "Export 5 cards…"
