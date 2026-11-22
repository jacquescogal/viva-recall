# review-scheduling

## Purpose

FSRS scheduling of ready cards: the due queue, verdict-to-rating mapping, manual self-rating, the append-only review log and schedule replay.

## Requirements

### Requirement: FSRS scheduling
The system SHALL schedule every `ready` card with FSRS, using the `ts-fsrs` library and default parameters. A new card SHALL start due immediately.

#### Scenario: New card
- **WHEN** a card first becomes `ready`
- **THEN** it gets a new FSRS card state with its due date set to now

### Requirement: Due queue
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all decks.

#### Scenario: Mixed statuses
- **WHEN** a deck has due cards that are `ready`, `needs_attention`, and `generating`
- **THEN** only the `ready` cards appear in the session

#### Scenario: Study across decks
- **WHEN** the user selects "Biology" and "Chemistry" and starts a session
- **THEN** due ready cards from both decks are queued together, ordered by due date

#### Scenario: Nothing selected
- **WHEN** the user starts a session with no deck selected
- **THEN** due ready cards from every deck are queued

### Requirement: Verdict to rating mapping
For auto-marked cards, the system SHALL map verdicts to FSRS ratings as follows:
- `correct` → Good
- `wrong` (any subtype, including incomplete) → Again
- `unsure` → no rating until the user self-rates it or an appeal resolves it

After a `correct` verdict, the system SHALL offer an optional one-tap "Easy" upgrade before moving on.

#### Scenario: Correct then Easy
- **WHEN** the verdict is `correct` and the user taps Easy
- **THEN** the review is logged with rating Easy

#### Scenario: Incomplete answer
- **WHEN** the verdict is `wrong` with subtype `incomplete`
- **THEN** the review is logged with rating Again

### Requirement: Manual self-rating
For cards with manual marking on, the system SHALL show the user's answer next to the card's answer key and ask the user to choose Again, Hard, Good, or Easy. The chosen rating SHALL go to FSRS directly.

#### Scenario: Manual card review
- **WHEN** the user answers a manual-marking card and picks Hard
- **THEN** FSRS applies Hard and no marker call is made

### Requirement: Append-only review log
Every review SHALL append a review-log entry with:
- the card's FSRS state before and after
- the rating, and its source (`auto`, `manual`, `self_rated_unsure`, `appeal_override`)
- the mark ID, if there is one
- the timestamp

Entries SHALL never be deleted. A replaced entry SHALL be marked `superseded`, with a link to its replacement.

#### Scenario: Log written
- **WHEN** any rating is applied
- **THEN** a log entry with both FSRS states and the rating source exists for that card

### Requirement: Schedule replay after overturned mark
When an appeal overturns a past mark's rating, the system SHALL mark the original log entry `superseded`, write a replacement entry with the corrected rating and its original timestamp, and recompute the card's FSRS state by replaying every non-superseded entry from the card's initial state in time order.

#### Scenario: Override the most recent review
- **WHEN** the last review was rated Again and an appeal overturns it to Good
- **THEN** the card's FSRS state and due date equal what they would have been had Good been applied at that original time

#### Scenario: Override an older review
- **WHEN** an appeal overturns a review that has later reviews after it
- **THEN** all later non-superseded reviews are replayed in order on top of the corrected one, and the card's current state reflects the full corrected history
