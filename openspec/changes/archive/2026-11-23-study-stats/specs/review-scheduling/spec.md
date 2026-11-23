# Spec Delta

## MODIFIED Requirements

### Requirement: Due queue
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

#### Scenario: Mixed statuses
- **WHEN** a deck has due cards that are `ready`, `needs_attention`, and `generating`
- **THEN** only the `ready` cards appear in the session

#### Scenario: Study across decks
- **WHEN** the user selects "Biology" and "Chemistry" and starts a session
- **THEN** due ready cards from both decks are queued together, ordered by due date

#### Scenario: Nothing selected
- **WHEN** the user starts a session with no deck selected
- **THEN** due ready cards from every deck are queued

### Requirement: Append-only review log
Every review SHALL append a review-log entry with:
- the card's FSRS state before and after
- the rating, and its source (`auto`, `manual`, `self_rated_unsure`, `appeal_override`)
- the mark ID, if there is one
- the timestamp
- the answer duration in milliseconds, if it was timed

Entries SHALL never be deleted. A replaced entry SHALL be marked `superseded`, with a link to its replacement. A replacement SHALL keep the answer duration of the entry it replaces.

#### Scenario: Log written
- **WHEN** any rating is applied
- **THEN** a log entry with both FSRS states and the rating source exists for that card

#### Scenario: Duration kept on replacement
- **WHEN** a review with a 40-second answer duration is upgraded to Easy, or overturned by an appeal
- **THEN** the replacement entry also records 40 seconds, and the superseded entry keeps its own

#### Scenario: Untimed history
- **WHEN** a log entry was written before answer timing existed
- **THEN** its answer duration is empty, and it is treated as "not timed" rather than zero

## ADDED Requirements

### Requirement: Study ahead
The system SHALL start a study-ahead session for a chosen future local date, queuing every `ready` card in the selected deck(s) whose due date is on or before the end of that date, ordered by due date. Cards already due SHALL come first. Each study-ahead review SHALL be a normal FSRS review at the actual review time, with the usual rating rules and sources.

#### Scenario: Ahead to a day
- **WHEN** today has 12 due cards, tomorrow has 4 and the day after has 7, and the user studies ahead to the day after
- **THEN** the session queues 23 cards: the 12 due now first, then tomorrow's 4, then the day after's 7

#### Scenario: Early review is scheduled from now
- **WHEN** a card due in three days is answered correctly in a study-ahead session
- **THEN** FSRS applies Good at the current time, and the card's new due date is computed from now

#### Scenario: Ahead respects deck selection
- **WHEN** only "Biology" is selected and the user studies ahead to Friday
- **THEN** only Biology cards due on or before the end of Friday are queued

### Requirement: Answer timing
The system SHALL time each study answer from when the question is shown until the result is shown, including marking time. The time SHALL be stored with the answer's mark, if any, and copied to every review-log entry for that answer, including ratings applied later by self-rating or an appeal. Time spent choosing a self-rating SHALL NOT be counted.

#### Scenario: Auto-marked answer
- **WHEN** the question has been shown for 30 seconds before submit and marking takes 2 seconds
- **THEN** the mark and its review-log entry both record about 32 seconds

#### Scenario: Unsure answer rated later
- **WHEN** an unsure answer took 25 seconds, and the user then spends 10 seconds before self-rating it
- **THEN** the review-log entry records about 25 seconds

#### Scenario: Manual card
- **WHEN** a manual-marking card's question is shown for 20 seconds before submit
- **THEN** the review-log entry for the user's rating records about 20 seconds
