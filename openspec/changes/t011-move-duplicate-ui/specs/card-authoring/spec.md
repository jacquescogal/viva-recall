## ADDED Requirements

### Requirement: Card page deck and actions
The card page SHALL show the card's deck by its full path, and SHALL offer "Move to…" and "Duplicate" beside Delete for both free-text and multiple-choice cards. A failed move or duplicate SHALL show a readable error and change nothing.

#### Scenario: Multiple-choice card
- **WHEN** the user opens a multiple-choice card
- **THEN** "Move to…" and "Duplicate" are shown beside Delete

#### Scenario: Duplicate a card that was deleted
- **WHEN** the card is deleted elsewhere and the user then duplicates it
- **THEN** a readable sentence says the card no longer exists and no card is created

### Requirement: Move a card from its page
"Move to…" on the card page SHALL open the single-select deck picker without the card's current deck. Choosing a deck SHALL move the card there, and the page SHALL then show the new deck.

#### Scenario: Move from the card page
- **WHEN** the user clicks "Move to…" on a card in Biology and chooses Chemistry
- **THEN** the card is in Chemistry and the page shows Chemistry as its deck

### Requirement: Duplicate a card from its page
"Duplicate" on the card page SHALL offer a target deck that defaults to the card's current deck. Confirming SHALL create the copy in the target deck and open the copy's page.

#### Scenario: Duplicate into the same deck
- **WHEN** the user opens a card in Biology, clicks Duplicate and confirms without changing the deck
- **THEN** a copy of the card is created in Biology and its page opens

#### Scenario: Duplicate into another deck
- **WHEN** the user clicks Duplicate, chooses Chemistry and confirms
- **THEN** the copy is created in Chemistry and its page opens, and the original stays in its deck

### Requirement: Explain a missing deck when writing a multiple-choice card
When the user is writing a multiple-choice card and no deck is chosen, the hint beside Submit SHALL say to choose a deck.

#### Scenario: No deck chosen
- **WHEN** the user is in multiple-choice mode and no deck is chosen
- **THEN** Submit is disabled and the hint beside it includes "Choose a deck"
