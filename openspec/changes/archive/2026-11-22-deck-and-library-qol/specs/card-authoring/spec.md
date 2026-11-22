## MODIFIED Requirements

### Requirement: Create cards with user-written question and answer
The system SHALL let the user create a card with a question and an answer they write. The answer is the authority for what counts as correct. Cards SHALL belong to a deck. The Write cards screen SHALL choose the deck with the single-select deck picker, with creation enabled, so the user can create a new deck without leaving the screen. The chosen deck SHALL stay selected for the next card.

#### Scenario: Submit a card
- **WHEN** the user writes a question and an answer and submits the card
- **THEN** the card is saved with status `queued` and the editor clears so the user can write the next card

#### Scenario: Create a deck while writing
- **WHEN** the user types a new deck name into the deck picker on Write cards and chooses "Create deck “…”"
- **THEN** the deck is created and selected, and the next submitted card is saved into it

#### Scenario: No decks yet
- **WHEN** no decks exist
- **THEN** the deck picker prompts the user to type a name to create their first deck, and submitting is disabled until a deck is chosen

## ADDED Requirements

### Requirement: Confirm before deleting a card
Deleting a card SHALL require an in-app confirmation that states that the card's marks, appeals and review history will be deleted. Cancelling SHALL leave the card unchanged.

#### Scenario: Cancel delete
- **WHEN** the user clicks Delete on a card and then Cancel
- **THEN** the card and its history remain
