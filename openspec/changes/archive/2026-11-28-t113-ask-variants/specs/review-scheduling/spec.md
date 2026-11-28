## ADDED Requirements

### Requirement: Study shows the question chosen for the card
The study queue SHALL say, for each card, which reworded question it asks, if any (see **Which question is asked** in
question-variants). The Study screen SHALL show that question and SHALL send which reworded question it showed with
the answer, so the answer is marked against the question shown.

#### Scenario: Reworded question shown and submitted
- **GIVEN** a study queue whose card is asked with a reworded question
- **WHEN** the learner answers it
- **THEN** the Study screen showed the reworded question and the answer is submitted with that reworded question

### Requirement: Retries keep the wording
A card put back in a study session (a retry) SHALL be asked with the same question it was shown with earlier in the
session.

#### Scenario: Retry of a reworded question
- **GIVEN** a card shown with a reworded question and rated Again
- **WHEN** it comes back about 3 cards later
- **THEN** the same reworded question is shown

### Requirement: Marks record the question shown
Every new mark SHALL record the question that was shown for it: the reworded question's text, or the card's question.
Marks made before this was recorded SHALL have none.

#### Scenario: Reworded question recorded
- **WHEN** an answer to a reworded question is marked
- **THEN** the mark records the reworded question's text as the question shown

#### Scenario: Original recorded
- **WHEN** an answer to the card's original question is marked
- **THEN** the mark records the card's question as the question shown

### Requirement: Ratings take no time zone
Submitting an answer and rating a card manually or by self-rating SHALL NOT take a time zone: a rating changes only
the rated card.

#### Scenario: Trailing time zone refused
- **WHEN** a manual rating is sent with a trailing time zone argument
- **THEN** the request is refused as having too many arguments
