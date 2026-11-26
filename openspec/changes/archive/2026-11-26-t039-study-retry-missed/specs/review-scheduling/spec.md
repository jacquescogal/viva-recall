## ADDED Requirements

### Requirement: Retry missed cards in the session
When a card's outcome in a study session is rating 1 (Again), whether from an auto "wrong" verdict, a manual or self rating, or an appeal resolved to Again, the session SHALL show that card again about 3 cards later: after three more cards, or at the end of the session if fewer remain. The retry SHALL be a normal review, marked, logged and scheduled through the usual rating rules. Study-ahead sessions SHALL retry the same way.

#### Scenario: Wrong answer comes back
- **WHEN** a 5-card session is on card 1 and it is marked wrong
- **THEN** cards 2, 3 and 4 are shown next, then card 1 again, then card 5

#### Scenario: Retry answered correctly
- **WHEN** a retried card is answered and marked correct
- **THEN** the retry is logged and scheduled as a Good review, and the card does not come back again in the session

#### Scenario: Retry missed again
- **WHEN** a retried card is rated Again on its retry
- **THEN** it comes back again about 3 cards later

#### Scenario: Rated 2 or higher
- **WHEN** a card is rated Hard, Good or Easy
- **THEN** it does not come back in the session

#### Scenario: Last card missed
- **WHEN** the last card in the queue is rated Again
- **THEN** it is shown again at the end of the session

#### Scenario: Unsure answer
- **WHEN** the marker is unsure about an answer and the user self-rates it Again
- **THEN** the card comes back; if it is self-rated 2 or higher, or the appeal is closed without a rating, it does not

#### Scenario: Multiple-choice retry is reshuffled
- **WHEN** a multiple-choice card comes back in the session
- **THEN** its same options are shown in a fresh random order, and the chosen option is marked by which option it is

#### Scenario: Study ahead
- **WHEN** a card is rated Again in a study-ahead session
- **THEN** it comes back about 3 cards later in the same way

### Requirement: Retries grow the session total
Each time a card is put back into the session, the session total SHALL grow by one. The progress bar's maximum, its popup and its value text SHALL use the grown total, and the cards finished SHALL count every finished entry, so the fill MAY step back slightly when a card is put back.

#### Scenario: Total after a retry
- **WHEN** card 1 of a 5-card session is marked wrong and the user moves on
- **THEN** the progress bar's maximum is 6 and the popup reads "Card 2 of 6 · 5 left"

### Requirement: Retry badge
A card shown again because it was missed earlier in the session SHALL carry a small "Retry" badge on its card. A card shown for the first time SHALL NOT.

#### Scenario: Badge on the retry
- **WHEN** a missed card comes back in the session
- **THEN** its card shows a "Retry" badge, and first-time cards show none
