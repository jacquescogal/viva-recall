## MODIFIED Requirements

### Requirement: Manage decks panel
The Library SHALL offer a "Manage decks" panel listing every deck as an indented tree, each subdeck under its parent, archived decks included, with its card count and due count (both including its subdecks), and Rename, New subdeck, Move to…, a state control and Delete actions for each. The delete dialog's subdeck count SHALL cover archived subdecks, and when any of them are effectively archived the dialog SHALL say how many.

#### Scenario: Open panel
- **WHEN** the user clicks "Manage decks" in the Library
- **THEN** each deck is listed with its card and due counts and Rename and Delete actions

#### Scenario: Tree with roll-up counts
- **WHEN** "B" (2 cards) is under "A" (1 card) and the user opens Manage decks
- **THEN** "B" is listed indented directly under "A", "A" shows 3 cards and "B" shows 2 cards

#### Scenario: Delete dialog counts archived subdecks
- **WHEN** "A" has an active subdeck and an archived subdeck and the user clicks Delete on "A"
- **THEN** the dialog says "A" has 2 subdecks

#### Scenario: Delete dialog names archived subdecks
- **WHEN** "A" has 3 subdecks, 2 of them archived, and the user clicks Delete on "A"
- **THEN** the dialog says its 3 subdecks include 2 archived subdecks

#### Scenario: No archived subdecks
- **WHEN** none of "A"'s subdecks are archived and the user clicks Delete on "A"
- **THEN** the dialog does not mention archived subdecks

### Requirement: Deck counts include subdecks
A deck's card count and due count SHALL include the cards of all its subdecks, at every depth. The due count SHALL include only subdecks that the deck's selection would study: those with the same effective state as the deck. An effectively archived deck SHALL show no due cards.

#### Scenario: Parent counts a subdeck's cards
- **WHEN** "B" is moved under "A", "A" has one due card and "B" has two cards of which one is due
- **THEN** "A" shows 3 cards and 2 due, and "B" shows 2 cards and 1 due

#### Scenario: Inactive subdeck's due cards
- **WHEN** active "A" has one due card and its inactive subdeck "B" has one due card
- **THEN** "A" shows 2 cards and 1 due, and "B" shows 1 due

#### Scenario: Archived deck's due count
- **WHEN** "Physics" is archived and has due cards
- **THEN** its due count is 0

#### Scenario: Active parent counts an archived subdeck's cards
- **WHEN** active "A" has no cards of its own and its archived subdeck "B" holds 3 cards
- **THEN** "A"'s card count includes those 3 cards
