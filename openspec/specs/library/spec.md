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
The Library's deck selection, search text, attention filter and "Show archived" toggle SHALL be kept while the app is open, so returning to the Library from a card, a repair, or another screen restores them. They SHALL reset when the app restarts.

#### Scenario: Back from a card
- **WHEN** the user filters to "Biology", searches "enzyme", opens a card and returns to the Library
- **THEN** the "Biology" selection and the "enzyme" search are still applied

#### Scenario: Show archived kept
- **WHEN** the user turns on "Show archived", opens a card and returns to the Library
- **THEN** "Show archived" is still on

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

### Requirement: Select cards in the Library
Each Library row SHALL have a checkbox that selects the card without opening it. The table header SHALL have a select-all checkbox that selects every card currently shown, or clears them when all shown cards are already selected; it SHALL show a mixed state when only some are selected. Cards hidden by the filters SHALL never be selected: changing the deck selection, search text or attention filter SHALL clear the selection. The toolbar SHALL show how many cards are selected.

#### Scenario: Select all shown cards
- **WHEN** the filters show 12 cards and the user ticks the header checkbox
- **THEN** all 12 rows are ticked and the toolbar says "12 selected"

#### Scenario: Clear all
- **WHEN** every shown card is selected and the user ticks the header checkbox again
- **THEN** no rows are selected

#### Scenario: Filter change clears the selection
- **WHEN** 3 rows are selected and the user changes the search text
- **THEN** no rows are selected

#### Scenario: Ticking a row does not open the card
- **WHEN** the user ticks a row's checkbox
- **THEN** the row is selected and the Library stays open

### Requirement: Move selected cards
The Library toolbar SHALL have a "Move to…" control that is disabled when no rows are selected. It SHALL open the single-select deck picker; choosing a deck SHALL move every selected card to it, clear the selection, and show the flash message "Moved N cards to <deck>", naming the deck by its path when it is nested (shortened to "… / " and its last 3 levels when deeper than 3 levels) and saying "card" when N is 1. If the move fails, the Library SHALL show the error and keep the selection.

#### Scenario: Move four cards
- **WHEN** 4 rows are selected and the user chooses "Move to…" and then "Biology"
- **THEN** the 4 rows show Biology as their deck and the flash reads "Moved 4 cards to Biology"

#### Scenario: Move to a nested deck
- **WHEN** 1 row is selected and the user moves it to the subdeck "Cells" of "Biology"
- **THEN** the flash reads "Moved 1 card to Biology / Cells"

#### Scenario: Move to a deep deck
- **WHEN** 2 rows are selected and the user moves them to deck "D" at "A / B / C / D"
- **THEN** the flash reads "Moved 2 cards to … / B / C / D"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** the "Move to…" control is disabled

### Requirement: Deck filter includes subdecks
The Library deck filter SHALL list the cards of every selected deck and of all decks below it, at any depth, and each row SHALL show its deck's path, shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as the tooltip. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and the Library is filtered to A
- **THEN** cards from A and B are listed and each row shows its deck's full path, e.g. "A / B"

#### Scenario: Deep deck row
- **WHEN** a listed card is in deck "D" at "A / B / C / D"
- **THEN** its row's deck reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Export a parent deck
- **WHEN** the Library is filtered to A, which has 2 cards of its own and 3 in subdeck B
- **THEN** the Export control reads "Export 5 cards…"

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
