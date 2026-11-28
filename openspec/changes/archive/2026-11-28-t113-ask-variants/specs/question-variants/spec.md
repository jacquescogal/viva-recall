## ADDED Requirements

### Requirement: Which question is asked
Each time a card is put in a study queue or an exam, the system SHALL choose the question to ask. It SHALL ask the
card's original question on the card's first showing (the card has never been rated), when the card's "Use reworded
questions" setting is off, for a multiple-choice card, and when the card has no fresh reworded question. Otherwise it
SHALL ask the original or one of the card's fresh reworded questions, each equally likely. A stale reworded question
SHALL never be asked.

#### Scenario: First showing is the original
- **GIVEN** a new card that has never been rated and has two fresh reworded questions
- **WHEN** it is first studied
- **THEN** the original question is shown

#### Scenario: Only the original or a fresh reworded question
- **GIVEN** a review card with one fresh and one stale reworded question
- **WHEN** it is studied repeatedly with a seeded random source
- **THEN** each showing is the original or the fresh reworded question, both are shown at least once, and the stale one is never shown

#### Scenario: Setting off
- **GIVEN** a review card with a fresh reworded question and "Use reworded questions" switched off
- **WHEN** it is studied or examined
- **THEN** the original question is always shown

#### Scenario: Only stale reworded questions
- **GIVEN** a review card whose reworded questions are all stale
- **WHEN** it is studied
- **THEN** the original question is shown

### Requirement: Reworded questions are marked with the card's checks
An answer to a reworded question SHALL be marked by one marker request against the card's own checks, with the
question as shown given to the marker. Asking a reworded question SHALL make no other model call.

#### Scenario: Marker sees the reworded question
- **GIVEN** a review card shown with its fresh reworded question
- **WHEN** the learner submits an answer
- **THEN** one marker request is made with the reworded question and the card's checks, and no generator call is made

### Requirement: Appeals use the question as shown
An appeal on a study mark or an exam answer SHALL give the appeal agent the question as it was shown, and the card's
question (which its checks were written for) when the two differ. A study mark with no recorded question SHALL use
the card's question.

#### Scenario: Appeal on a reworded question
- **GIVEN** a study mark of an answer to a reworded question
- **WHEN** it is appealed and the learner sends a message
- **THEN** the appeal agent's context holds the reworded question's text as the question asked, and the card's question

#### Scenario: Appeal on the original question
- **GIVEN** a study mark of an answer to the card's unchanged original question
- **WHEN** it is appealed
- **THEN** the appeal agent's context shows the card's question only
