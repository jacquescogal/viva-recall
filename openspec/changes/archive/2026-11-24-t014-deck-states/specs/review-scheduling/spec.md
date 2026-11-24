## MODIFIED Requirements

### Requirement: Due queue
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all effectively active decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

#### Scenario: Mixed statuses
- **WHEN** a deck has due cards that are `ready`, `needs_attention`, and `generating`
- **THEN** only the `ready` cards appear in the session

#### Scenario: Study across decks
- **WHEN** the user selects "Biology" and "Chemistry" and starts a session
- **THEN** due ready cards from both decks are queued together, ordered by due date

#### Scenario: Nothing selected
- **WHEN** the user starts a session with no deck selected
- **THEN** due ready cards from every effectively active deck are queued

#### Scenario: Inactive deck left out of an empty selection
- **WHEN** "Biology" is active, "Chemistry" is inactive, both have due cards, and the user studies with no deck selected
- **THEN** only Biology's due cards are queued

#### Scenario: Inactive deck selected explicitly
- **WHEN** "Chemistry" is inactive and the user selects it and starts a session
- **THEN** its due ready cards are queued

#### Scenario: Archived deck selected
- **WHEN** "Physics" is effectively archived and its id is in the selection
- **THEN** none of its cards are queued, and submitting an answer for one of them is refused

### Requirement: Selected decks include their subdecks
When the user selects decks for study, the due queue and a study-ahead session SHALL include the cards of every selected deck and of all decks below it, at any depth, each card once, ordered by due date as usual. A selected deck SHALL bring in only the subdecks with the same effective state as itself, and effectively archived decks SHALL never be included.

#### Scenario: Study a parent deck
- **WHEN** deck A has subdeck B, A has 2 due ready cards and B has 3, and the user studies with only A selected
- **THEN** all 5 cards are queued in due order

#### Scenario: Study ahead with a parent deck
- **WHEN** deck A has subdeck B with a card due tomorrow, and the user studies ahead to tomorrow with only A selected
- **THEN** B's card is queued

#### Scenario: Parent and subdeck both selected
- **WHEN** the user selects both A and its subdeck B
- **THEN** each of B's due cards is queued once

#### Scenario: Inactive subdeck of a selected active deck
- **WHEN** active deck A has inactive subdeck B, and the user studies with only A selected
- **THEN** A's due cards are queued and B's are not

#### Scenario: Archived subdeck of a selected deck
- **WHEN** inactive deck A has archived subdeck B, and the user studies with only A selected
- **THEN** A's due cards are queued and B's are not
