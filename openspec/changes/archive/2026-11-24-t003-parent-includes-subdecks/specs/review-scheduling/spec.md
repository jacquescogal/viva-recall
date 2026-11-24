## ADDED Requirements

### Requirement: Selected decks include their subdecks
When the user selects decks for study, the due queue and a study-ahead session SHALL include the cards of every selected deck and of all decks below it, at any depth, each card once, ordered by due date as usual.

#### Scenario: Study a parent deck
- **WHEN** deck A has subdeck B, A has 2 due ready cards and B has 3, and the user studies with only A selected
- **THEN** all 5 cards are queued in due order

#### Scenario: Study ahead with a parent deck
- **WHEN** deck A has subdeck B with a card due tomorrow, and the user studies ahead to tomorrow with only A selected
- **THEN** B's card is queued

#### Scenario: Parent and subdeck both selected
- **WHEN** the user selects both A and its subdeck B
- **THEN** each of B's due cards is queued once
