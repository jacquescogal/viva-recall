# library

## Purpose

The Library card list: multi-deck filtering, keyword search, the attention filter, and filters that persist across navigation.

## Requirements

### Requirement: Library card list
The Library SHALL show one table of cards with each card's question, deck, and status. Above it a toolbar SHALL hold a multi-select deck picker, a keyword search box, and a "Needs attention only" filter. An empty deck selection SHALL mean all decks.

#### Scenario: Cards from several decks
- **WHEN** the user selects "Biology" and "Chemistry"
- **THEN** the table lists cards from both decks and each row shows its deck name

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
The Library SHALL show a dismissible one-line message when another screen sends the user there with one, such as after a repair is applied.

#### Scenario: Arrive after repair
- **WHEN** the user is sent to the Library after applying "Correct the answer"
- **THEN** the Library shows "Applied: Correct the answer · new checks are being generated" until dismissed or the user navigates away
