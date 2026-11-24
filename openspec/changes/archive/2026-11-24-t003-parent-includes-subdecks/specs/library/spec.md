## ADDED Requirements

### Requirement: Deck filter includes subdecks
The Library deck filter SHALL list the cards of every selected deck and of all decks below it, at any depth, and each row SHALL show its deck's full path. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and the Library is filtered to A
- **THEN** cards from A and B are listed and each row shows its deck's full path, e.g. "A / B"

#### Scenario: Export a parent deck
- **WHEN** the Library is filtered to A, which has 2 cards of its own and 3 in subdeck B
- **THEN** the Export control reads "Export 5 cards…"
