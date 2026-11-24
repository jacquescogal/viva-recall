## ADDED Requirements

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
The Library toolbar SHALL have a "Move to…" control that is disabled when no rows are selected. It SHALL open the single-select deck picker; choosing a deck SHALL move every selected card to it, clear the selection, and show the flash message "Moved N cards to <deck>", naming the deck by its full path when it is nested and saying "card" when N is 1. If the move fails, the Library SHALL show the error and keep the selection.

#### Scenario: Move four cards
- **WHEN** 4 rows are selected and the user chooses "Move to…" and then "Biology"
- **THEN** the 4 rows show Biology as their deck and the flash reads "Moved 4 cards to Biology"

#### Scenario: Move to a nested deck
- **WHEN** 1 row is selected and the user moves it to the subdeck "Cells" of "Biology"
- **THEN** the flash reads "Moved 1 card to Biology / Cells"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** the "Move to…" control is disabled
