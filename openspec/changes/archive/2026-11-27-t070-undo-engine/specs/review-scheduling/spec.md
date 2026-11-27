## MODIFIED Requirements

### Requirement: Append-only review log
Every review SHALL append a review-log entry with:
- the card's FSRS state before and after
- the rating, and its source (`auto`, `manual`, `self_rated_unsure`, `appeal_override`)
- the mark ID, if there is one
- the timestamp
- the answer duration in milliseconds, if it was timed

Entries SHALL never be deleted, even when undone. A replaced entry SHALL be marked `superseded`, with a link to its replacement. A replacement SHALL keep the answer duration of the entry it replaces.

#### Scenario: Log written
- **WHEN** any rating is applied
- **THEN** a log entry with both FSRS states and the rating source exists for that card

#### Scenario: Duration kept on replacement
- **WHEN** a review with a 40-second answer duration is upgraded to Easy, or overturned by an appeal
- **THEN** the replacement entry also records 40 seconds, and the superseded entry keeps its own

#### Scenario: Untimed history
- **WHEN** a log entry was written before answer timing existed
- **THEN** its answer duration is empty, and it is treated as "not timed" rather than zero

#### Scenario: Undone entry kept
- **WHEN** a rating is undone
- **THEN** its entry still exists with its undo time set, and the card's Review log labels it "Undone"

## ADDED Requirements

### Requirement: Undo a rating
The system SHALL let the card's latest live rating be undone: the entry is marked undone and the card's FSRS state and due date return to the entry's state before. Undo SHALL refuse, with a readable error and no change, an entry that is missing, replaced, retired by a schedule reset, already undone, not the card's latest live entry, in an archived deck, or whose mark was disputed. Undone entries SHALL be left out of statistics.

#### Scenario: Undo the second of two ratings
- **WHEN** a card rated Again then Good has the Good rating undone
- **THEN** its FSRS state and due date equal those right after the Again rating, and the Good entry still exists marked undone

#### Scenario: Undo a card's only rating
- **WHEN** a card's only rating is undone
- **THEN** its FSRS state equals that rating's state before, and review counts, retention and the study heatmap no longer include it

#### Scenario: Undo an Easy upgrade
- **WHEN** an Easy upgrade replaced a Good rating and the replacement is undone
- **THEN** the card returns to its state before that review

#### Scenario: Refused undo
- **WHEN** undo is asked for an entry that is not the card's latest live entry, is already undone, or whose mark has an appeal
- **THEN** it is refused with a readable error and the card and log are unchanged

#### Scenario: Appeal on an undone rating
- **WHEN** an appeal closes on a mark whose rating was undone
- **THEN** the verdict changes but no review-log entry is added and the schedule is unchanged
