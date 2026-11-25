## MODIFIED Requirements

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
