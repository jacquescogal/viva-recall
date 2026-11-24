## ADDED Requirements

### Requirement: Move cards to another deck
The system SHALL move a set of cards to another existing deck in one transaction. Moved cards SHALL keep their check versions, active check set, marks, appeals, regression bank, review log and schedule unchanged, the same as cards moved when their deck is deleted. If the target deck or any of the cards does not exist, the move SHALL fail and no card SHALL change.

#### Scenario: Move cards with history
- **WHEN** 3 cards in Chemistry with review history are moved to Biology
- **THEN** they are in Biology with identical FSRS state, review log and check versions

#### Scenario: Move to a nonexistent deck
- **WHEN** a move targets a deck that does not exist
- **THEN** the move fails with a readable error and every card stays in its deck with nothing changed

#### Scenario: Move includes a deleted card
- **WHEN** a move lists a card that no longer exists alongside existing cards
- **THEN** the move fails and none of the existing cards change deck

### Requirement: Duplicate a card
The system SHALL duplicate a card into an existing deck as a new card with the source's question, answer, manual-marking flag, status and other card content. The active check set SHALL be copied as the copy's version 1, with its markability verdict and data, and the bank entries SHALL be copied. The copy SHALL get a fresh schedule due now and SHALL have no marks, appeals, repair sessions or review log.

#### Scenario: Duplicate a ready card
- **WHEN** a ready card with checks and 4 bank entries is duplicated
- **THEN** the new card is `ready` with an identical active check set at version 1, has 4 bank entries, is due now, and has no marks or review log

#### Scenario: Source is untouched
- **WHEN** a card with marks and review history is duplicated
- **THEN** the source card keeps its deck, check versions, bank, marks, review log and schedule unchanged

#### Scenario: Duplicate a card still generating
- **WHEN** a card that is `queued` or `generating` is duplicated
- **THEN** the copy is `queued` and joins the generation queue

#### Scenario: Duplicate a multiple-choice card
- **WHEN** a multiple-choice card is duplicated
- **THEN** the copy is a `ready` multiple-choice card with the same question and options, a fresh schedule due now, and it is never put in the generation queue

#### Scenario: Duplicate into a nonexistent deck
- **WHEN** a card is duplicated into a deck that does not exist
- **THEN** the duplication fails and no card is created
