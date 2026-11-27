## MODIFIED Requirements

### Requirement: Due queue
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date, within the daily limits. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all effectively active decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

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

#### Scenario: Daily limit applied
- **WHEN** a deck has 500 due new cards, nothing was reviewed today and the limits are the defaults
- **THEN** the session queues 30 of them, the earliest due first

### Requirement: Study ahead
The system SHALL start a study-ahead session for a chosen future local date, queuing every `ready` card in the selected deck(s) whose due date is on or before the end of that date, ordered by due date, without applying the daily limits. Cards already due SHALL come first. Each study-ahead review SHALL be a normal FSRS review at the actual review time, with the usual rating rules and sources.

#### Scenario: Ahead to a day
- **WHEN** today has 12 due cards, tomorrow has 4 and the day after has 7, and the user studies ahead to the day after
- **THEN** the session queues 23 cards: the 12 due now first, then tomorrow's 4, then the day after's 7

#### Scenario: Early review is scheduled from now
- **WHEN** a card due in three days is answered correctly in a study-ahead session
- **THEN** FSRS applies Good at the current time, and the card's new due date is computed from now

#### Scenario: Ahead respects deck selection
- **WHEN** only "Biology" is selected and the user studies ahead to Friday
- **THEN** only Biology cards due on or before the end of Friday are queued

#### Scenario: Ahead ignores daily limits
- **WHEN** today's new-card limit is used up and 40 new cards are due now
- **THEN** a study-ahead session to today queues all 40
