## MODIFIED Requirements

### Requirement: Limited study queue
A study queue SHALL take due cards in due order, leaving out cards deferred because a sibling in their note is queued (see card-notes), and SHALL admit a new or review card only while its deck, and each ancestor deck up to the highest selected deck above it, has allowance left for that kind today; admitting it SHALL use one from each. With no deck selected, every ancestor SHALL apply, so each top-level deck has its own allowance. Each selected deck SHALL get its own allowance.

#### Scenario: Import flood
- **WHEN** 500 new cards are due now in one deck, nothing was reviewed today and the limits are the defaults
- **THEN** 30 new cards are queued and 470 are held back

#### Scenario: Parent limit caps its subdecks
- **WHEN** "Bio" has a new-card limit of 5, its subdeck "Cell" has the default of 30, both hold due new cards, and all decks are studied
- **THEN** at most 5 new cards from Bio and Cell together are queued

#### Scenario: Subdeck limit inside its parent
- **WHEN** "Bio" has the default of 30 and its subdeck "Cell" has a new-card limit of 2, and Bio is studied
- **THEN** at most 2 of the queued new cards are from Cell, and Bio's other new cards fill the rest of its 30

#### Scenario: Each selected deck has its own allowance
- **WHEN** "Bio" and "Chem" are top-level decks with the default limits and 100 due new cards each, and both are selected
- **THEN** up to 60 new cards are queued, 30 from each

#### Scenario: Studying a subdeck alone
- **WHEN** "Bio" has a new-card limit of 5, its subdeck "Cell" has the default of 30, and only Cell is selected
- **THEN** up to 30 new cards from Cell are queued

#### Scenario: Reviews limited separately
- **WHEN** a deck has 400 due review cards and 50 due new cards with the default limits
- **THEN** 300 review cards and 30 new cards are queued

#### Scenario: Deferred siblings use no allowance
- **WHEN** both cards of a reverse note are due new cards and the deck's new-card limit is 1
- **THEN** one of them is queued, no new card is held back, and the lobby's cards to study today match the queue

### Requirement: Unlimited queues
Study-ahead queues, queues asked for with limits ignored, and exams SHALL not be limited by the daily limits; they SHALL include every card they would include without limits, apart from cards deferred because a sibling in their note is queued (see card-notes). Their reviews SHALL still count as done today.

#### Scenario: Study ahead past the limit
- **WHEN** today's limits are used up and the user studies ahead to tomorrow
- **THEN** every card due by the end of tomorrow is queued

#### Scenario: Ignoring limits
- **WHEN** today's limits are used up and a study queue is asked for with limits ignored
- **THEN** every due card is queued

#### Scenario: Exams not limited
- **WHEN** today's limits are used up and the user starts an exam
- **THEN** the exam draws its questions from all ready cards in the chosen decks as before

### Requirement: Held-back counts
The study statistics SHALL report, for the selected decks, how many cards today's limited queue would hold and how many due new cards and due review cards the limits hold back. The forecast SHALL report today's held-back new and review cards for the same decks. Learning cards, and cards deferred because a sibling in their note is queued, SHALL never be counted as held back.

#### Scenario: Counts after an import
- **WHEN** 500 new cards are due now, nothing was reviewed today and the limits are the defaults
- **THEN** the statistics report 30 cards to study and 470 new cards held back, and the forecast reports 470 new cards held back today

#### Scenario: Nothing held back
- **WHEN** fewer cards are due than the limits allow
- **THEN** the cards to study equal the due cards and nothing is held back

#### Scenario: Deferred siblings are not held back
- **WHEN** both cards of a reverse note are due and the limits allow both
- **THEN** the statistics report one card to study for that note and nothing held back

