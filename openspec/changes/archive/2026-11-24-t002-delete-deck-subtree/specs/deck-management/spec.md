# Spec Delta

## MODIFIED Requirements

### Requirement: Delete a deck
Deleting an empty deck (no cards and no subdecks) SHALL remove it immediately. Deleting a deck that has cards or subdecks SHALL require the user to choose between moving its cards to another deck and deleting the cards with the deck. Either path SHALL run in a single transaction.

#### Scenario: Delete an empty deck
- **WHEN** the user deletes a deck that has no cards and no subdecks
- **THEN** the deck is removed without asking what to do with cards

#### Scenario: Failure changes nothing
- **WHEN** "A" contains "B" and deleting "A" with "Move cards" fails because the target deck no longer exists
- **THEN** "A", "B" and all their cards are unchanged

### Requirement: Deleting a deck with subdecks
Deleting a deck that has subdecks SHALL offer the same "Move cards" / "Delete cards" choice for its own cards. With "Move cards", its direct subdecks SHALL move up to the deleted deck's parent (or the top level) with their own subdecks and cards; one whose name is taken there SHALL be renamed "Name (2)", "Name (3)", … The target for the cards SHALL NOT be the deck or any of its subdecks. With "Delete cards", the deck, all its subdecks at every depth and all their cards SHALL be deleted.

#### Scenario: Delete a parent deck
- **WHEN** the user deletes "A" while "A" contains "B" without choosing "Move cards" or "Delete cards"
- **THEN** the delete fails with a readable message asking for the choice and both decks still exist

#### Scenario: Move cards and lift subdecks
- **WHEN** "A" (with cards) contains "B" (with cards) and the user deletes "A" choosing to move cards to "D"
- **THEN** "A"'s cards are in "D", "B" is top-level with its cards untouched, and "A" no longer exists

#### Scenario: Delete the whole subtree
- **WHEN** "A" contains "B" which contains "C", each with cards, and the user deletes "A" choosing "Delete cards" and types "A"
- **THEN** "A", "B", "C" and all their cards are removed

#### Scenario: Lifted subdeck name clash
- **WHEN** "A" contains "B", a top-level deck "B" exists, and the user deletes "A" choosing "Move cards"
- **THEN** the moved subdeck becomes "B (2)"

#### Scenario: Cards can't move into the subtree
- **WHEN** "A" (with cards) contains "B" and the user deletes "A" choosing to move cards to "B"
- **THEN** the delete fails with a readable message and nothing changes

#### Scenario: No cards of its own
- **WHEN** "A" has no cards but contains "B", and the user deletes "A" choosing "Move cards"
- **THEN** no target deck is needed, "B" moves up a level and "A" no longer exists

## REMOVED Requirements

### Requirement: Readable refusal to delete a parent deck
**Reason**: Decks with subdecks can now be deleted in one step.
**Migration**: Manage decks shows the delete dialog described in "Delete dialog for a deck with subdecks".

## ADDED Requirements

### Requirement: Delete dialog for a deck with subdecks
In Manage decks, choosing Delete on a deck that has subdecks SHALL open the delete dialog with the "Move cards" and "Delete cards" choices, and SHALL say how many direct subdecks it has and that they move up a level with "Move cards" or are deleted, with all their cards, with "Delete cards".

#### Scenario: Dialog states the subdeck count
- **WHEN** "A" contains 2 subdecks and the user clicks Delete on "A" in Manage decks
- **THEN** the dialog says those 2 subdecks will move up a level or be deleted, depending on the choice
