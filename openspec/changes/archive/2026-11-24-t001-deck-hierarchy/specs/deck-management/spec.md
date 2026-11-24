## MODIFIED Requirements

### Requirement: Unique deck names
Deck names SHALL be unique among decks with the same parent (top-level decks count as siblings) after trimming whitespace and comparing case-insensitively. The database SHALL enforce this with a unique index. Creating, renaming or moving a deck so that its name is taken by a sibling SHALL fail with a readable message naming the existing deck and, for a subdeck, its parent. Blank names SHALL be rejected.

#### Scenario: Duplicate differing only in case
- **WHEN** a deck "Biology" exists and the user creates a deck named " biology "
- **THEN** creation fails with "A deck named “Biology” already exists" and no deck is added

#### Scenario: Existing duplicates at upgrade
- **WHEN** the app upgrades a database that has two decks named "My deck"
- **THEN** the older keeps its name, the newer is renamed "My deck (2)", and the unique index is created

#### Scenario: Same name under different parents
- **WHEN** "Planets" exists under "Solar System" and the user creates "Planets" under "Exoplanets"
- **THEN** creation succeeds

#### Scenario: Duplicate under the same parent names the parent
- **WHEN** "Planets" exists under "Solar System" and the user creates " planets " under "Solar System"
- **THEN** creation fails with "A deck named “Planets” already exists in Solar System" and no deck is added

## ADDED Requirements

### Requirement: Nested decks
A deck SHALL either be top-level or have exactly one parent deck. The user SHALL be able to create a deck under an existing parent. A deck's path SHALL be shown as its ancestors' names and its own name joined by " / ", from the top-level deck down.

#### Scenario: Create under a parent
- **WHEN** the user creates "Planets" under "Solar System"
- **THEN** "Planets" has "Solar System" as its parent and its path is "Solar System / Planets"

#### Scenario: Unknown parent
- **WHEN** the user creates a deck under a parent that does not exist
- **THEN** creation fails with a readable message and no deck is added

### Requirement: Move a deck
The user SHALL be able to move a deck, with all its subdecks and cards, under another deck or to the top level. Moving a deck into itself or into one of its own subdecks SHALL fail with a readable "can't move a deck inside itself" message and change nothing.

#### Scenario: Move under another deck
- **WHEN** decks "A" and "B" are top-level and the user moves "B" under "A"
- **THEN** "B" has parent "A" and its path is "A / B"

#### Scenario: Move into a descendant
- **WHEN** "A" contains "B" which contains "C" and the user moves "A" under "C"
- **THEN** the move fails with a "can't move a deck inside itself" message and every deck keeps its parent

#### Scenario: Move into itself
- **WHEN** the user moves "A" under "A"
- **THEN** the move fails with a "can't move a deck inside itself" message and "A" keeps its parent

#### Scenario: Move onto a sibling's name
- **WHEN** "B" is top-level, "A" already contains a deck named "b", and the user moves "B" under "A"
- **THEN** the move fails with "A deck named “b” already exists in A" and "B" stays top-level

### Requirement: Deck counts include subdecks
A deck's card count and due count SHALL include the cards of all its subdecks, at every depth.

#### Scenario: Parent counts a subdeck's cards
- **WHEN** "B" is moved under "A", "A" has one due card and "B" has two cards of which one is due
- **THEN** "A" shows 3 cards and 2 due, and "B" shows 2 cards and 1 due

### Requirement: Upgrade keeps decks top-level
Upgrading a database created before nested decks SHALL make every existing deck top-level, keeping its name and cards unchanged.

#### Scenario: Upgrade from flat decks
- **WHEN** the app upgrades a database with decks "Biology" (2 cards) and "Chemistry"
- **THEN** both decks are top-level with the same names, and "Biology" still has its 2 cards

### Requirement: Deleting a deck with subdecks
Deleting a deck that still has subdecks SHALL fail with a readable message asking the user to move or delete its subdecks first, and SHALL change nothing.

#### Scenario: Delete a parent deck
- **WHEN** the user deletes "A" while "A" contains "B"
- **THEN** the delete fails with a readable message and both decks still exist
