## MODIFIED Requirements

### Requirement: Library card list
The Library content pane SHALL show cards in sectioned card tables, each row with the card's question, status and (outside "In this deck") deck. Its toolbar SHALL hold a keyword search box, a "Needs attention only" filter and a "Show archived" toggle; decks are chosen in the deck navigation panel. The header SHALL hold Import, Export and the deck's actions, but no "Manage decks" button; these open inline, one at a time. With no cards at all, the table SHALL offer Import alongside writing cards.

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

#### Scenario: Empty library with a deck current
- **WHEN** no cards exist and the user creates a deck "Biology", which becomes current
- **THEN** In this deck says there are no cards yet and offers Write cards and Import

### Requirement: Keyword search
The search box SHALL filter cards whose question or answer contains every whitespace-separated term in the query, case-insensitively. It SHALL combine with the deck and attention filters. When a card section has cards but none match, it SHALL say "No cards match" and offer to clear the search; clearing SHALL empty the search text and turn off "Needs attention only" while keeping the current deck and "Show archived".

#### Scenario: Multi-term search
- **WHEN** the user searches "rate inflation"
- **THEN** only cards whose question or answer contains both "rate" and "inflation" are shown

#### Scenario: No matches
- **WHEN** no card matches the filters
- **THEN** the table shows "No cards match" with a control to clear the filters

#### Scenario: Clearing keeps the current deck
- **WHEN** "A" is the current deck, the search "zzz" matches none of its cards and the user clears the search
- **THEN** the search box is empty and "A" is still the current deck

### Requirement: Select cards in the Library
Each row SHALL have a checkbox that selects the card without opening it. Each card table's header SHALL have a select-all checkbox that selects every card that table shows, or clears them when all are, keeping the other section's selection; it SHALL show a mixed state when only some are selected. Cards hidden by the filters SHALL never be selected: changing the deck selection, search text or attention filter SHALL clear the selection. The toolbar SHALL show how many cards are selected.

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

#### Scenario: Select across sections
- **GIVEN** "A" is current with 2 cards in "In this deck" and 3 in "In subdecks"
- **WHEN** the user ticks the "In this deck" header checkbox and then one "In subdecks" row
- **THEN** the toolbar says "3 selected" and the "In subdecks" header checkbox shows a mixed state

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

#### Scenario: Move cards selected in both sections
- **GIVEN** "A" is current and 1 card in "In this deck" and 2 in "In subdecks" are selected
- **WHEN** the user moves them to "C"
- **THEN** all 3 cards move to "C", the flash reads "Moved 3 cards to C" and no rows are selected

### Requirement: Deck filter includes subdecks
The Library's current deck SHALL list the cards of that deck and of all decks below it, at any depth: its own cards under "In this deck" and the others under "In subdecks". Rows under "In subdecks" SHALL show their deck's path relative to the current deck, and rows with "All decks" current their deck's full path; either is shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as the tooltip. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and A is the current deck
- **THEN** cards from A and B are listed, B's rows show "B" as their deck and hovering one shows the full path "A / B"

#### Scenario: Deep deck row
- **WHEN** "All decks" is current and a listed card is in deck "D" at "A / B / C / D"
- **THEN** its row's deck reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Deep relative path
- **WHEN** "A" is current and a card is in "A / B / C / D / E"
- **THEN** its "In subdecks" row's deck reads "… / C / D / E" and hovering it shows "A / B / C / D / E"

#### Scenario: Export a parent deck
- **WHEN** A is the current deck, with 2 cards of its own and 3 in subdeck B
- **THEN** the Export control reads "Export 5 cards…"

### Requirement: Import into the current deck
When a deck is current, the import panel SHALL start with that deck chosen as the deck for imported cards that name no deck. With "All decks" current, no deck SHALL be preselected. While the import panel is open and no file has been picked, changing the current deck SHALL change that preselection to the new current deck (none for "All decks"); once a file is picked, the user's choice is kept.

#### Scenario: Import with B current
- **WHEN** "B" is the current deck and the user chooses a file to import
- **THEN** the import preview's deck for the cards defaults to "B"

#### Scenario: Import with All decks current
- **WHEN** "All decks" is current and the user chooses a file without a deck column
- **THEN** no deck is preselected and the preview asks the user to choose one

#### Scenario: Deck changed with the import panel open
- **WHEN** the import panel is opened with "B" current, the user selects "C" and then chooses a file
- **THEN** the import preview's deck for the cards defaults to "C"

## ADDED Requirements

### Requirement: Deck breadcrumb
With a deck current, the content pane header's title SHALL be a breadcrumb of the deck's path, shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as its tooltip. Each visible ancestor in it SHALL be clickable and make that deck current (keeping the search, attention filter and "Show archived"); the current deck's own name is not a link. With "All decks" current the title SHALL read "All decks".

#### Scenario: Deep deck breadcrumb
- **GIVEN** "A / B / C / D" is the current deck
- **THEN** the breadcrumb reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Navigate up
- **GIVEN** "A / B / C / D" is the current deck
- **WHEN** the user clicks "B" in the breadcrumb
- **THEN** "A / B" becomes the current deck and is marked as selected in the panel

#### Scenario: Top-level deck
- **WHEN** "A" is the current deck
- **THEN** the breadcrumb reads "A" with no links

### Requirement: Deck pane sections
Below the header, the pane SHALL show, for the current deck, three sections in order: "Subdecks" (its direct subdecks, each with its name, the card count the pane would list for it, due count and state badge; clicking one makes it current), "In this deck" (a card table of the cards whose deck is the current deck) and "In subdecks" (a card table of the cards in decks below it, at any depth). Archived subdecks are listed only with "Show archived" on.

#### Scenario: Deck with a subdeck
- **GIVEN** "A" has subdeck "B", 2 cards directly in "A" and 3 in "B"
- **WHEN** "A" is selected
- **THEN** Subdecks lists "B" with 3 cards, In this deck lists the 2 cards, and In subdecks lists the 3 cards with deck "B"

#### Scenario: Open a subdeck
- **WHEN** "A" is current and the user clicks "B" under Subdecks
- **THEN** "A / B" becomes the current deck and is listed in the panel

#### Scenario: Search filters both sections
- **GIVEN** "A" has subdeck "B", 2 cards directly in "A" and 3 in "B", one card of each mentioning "orbit"
- **WHEN** "A" is selected and the user searches "orbit"
- **THEN** In this deck reads "1 of 2", In subdecks reads "1 of 3", each lists its matching card, and Export reads "Export 2 cards…"

### Requirement: Section counts and empty states
Search, the attention filter and "Show archived" SHALL apply to both card sections. Each section's title SHALL show its count, as "N of M" for a card section while a search or the attention filter applies. Each section SHALL show an empty state when it has nothing to list: "No subdecks" (with a control to create one), "No cards in this deck", "No cards in subdecks", or "No cards match" when its cards are all filtered out.

#### Scenario: Deck without subdecks
- **WHEN** a deck with no subdecks is selected
- **THEN** Subdecks says "No subdecks" and In subdecks says "No cards in subdecks"

#### Scenario: Counts
- **WHEN** "A" is current with 2 cards of its own and subdeck "B" with 3
- **THEN** the sections read "Subdecks · 1", "In this deck · 2" and "In subdecks · 3"

### Requirement: All decks pane
With "All decks" current, the content pane SHALL show a "Decks" section listing the top-level decks in the same form as Subdecks, and one "Cards" section listing every card the Library can show, each row with its deck's path; there is no "In this deck" section.

#### Scenario: All decks selected
- **GIVEN** decks "A" (containing "B") and "C", with cards in "B" and "C"
- **WHEN** "All decks" is current
- **THEN** Decks lists "A" and "C", and Cards lists the cards of "B" and "C" with their deck paths

### Requirement: Empty deck state
When the current deck and its subdecks hold no cards the Library can show, its card sections SHALL say the deck has no cards and SHALL NOT offer to clear the filters.

#### Scenario: Empty deck selected
- **WHEN** a deck with no cards is current
- **THEN** In this deck says "No cards in this deck", no "No cards match" or clear control is shown, and the deck stays current

### Requirement: Narrow window layout
On narrow windows (900px wide or less) the Library SHALL stack the deck navigation panel above the content pane, with the panel's height limited so the pane stays reachable.

#### Scenario: Narrow window
- **WHEN** the window is 800px wide
- **THEN** the deck navigation panel is shown above the content pane rather than beside it
