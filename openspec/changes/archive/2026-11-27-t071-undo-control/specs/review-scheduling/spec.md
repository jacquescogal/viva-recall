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
- **THEN** its entry still exists with its undo time set, and the card's Review log labels it "Undone", set apart from the rating, and shows a dash instead of a due date for it

### Requirement: Schedule replay after overturned mark
When an appeal overturns a past mark's rating, the system SHALL mark the original log entry `superseded`, write a replacement entry with the corrected rating and its original timestamp, and recompute the card's FSRS state by replaying every live entry (neither superseded nor undone) from the card's initial state in time order.

#### Scenario: Override the most recent review
- **WHEN** the last review was rated Again and an appeal overturns it to Good
- **THEN** the card's FSRS state and due date equal what they would have been had Good been applied at that original time

#### Scenario: Override an older review
- **WHEN** an appeal overturns a review that has later reviews after it
- **THEN** all later live reviews are replayed in order on top of the corrected one, and the card's current state reflects the full corrected history

#### Scenario: Undone entries are not replayed
- **WHEN** an appeal overturns a review and the card has an undone entry
- **THEN** the undone entry is left out of the replay and stays undone

## ADDED Requirements

### Requirement: Undo the last rating in a study session
The Study screen SHALL keep the ratings recorded in the current session, newest last, cleared when a session starts. An "Undo rating" control, shown during a session and on its summary, SHALL undo the newest one and show that card again unanswered, with focus in its answer box or option list. Repeated undo SHALL walk back newest first. After an Easy upgrade the replacement rating SHALL be the one undone.

#### Scenario: Undo a card already left
- **WHEN** card A was rated Good, card B is shown unanswered, and the user chooses Undo rating
- **THEN** the system undoes A's rating, A is shown unanswered with focus in its answer box, and once the session ends the summary lists A once

#### Scenario: Undo the card on screen
- **WHEN** the current card's rating is recorded and its result is shown
- **THEN** Undo rating undoes it and the same card is shown unanswered

#### Scenario: Newest first
- **WHEN** cards A, B and C were rated and Undo rating is chosen three times
- **THEN** C's, then B's, then A's ratings are undone, and A is shown

#### Scenario: From the summary
- **WHEN** the session summary is shown and the user chooses Undo rating
- **THEN** the last card's rating is undone and that card is shown unanswered

#### Scenario: Easy upgrade
- **WHEN** a correct answer was upgraded with "That was easy" and then undone
- **THEN** undo is asked for the Easy rating that replaced the Good one, and the card returns to its state before that review

#### Scenario: Nothing to undo
- **WHEN** a session has just started
- **THEN** Undo rating is shown disabled

#### Scenario: Refused by the system
- **WHEN** undo of the newest rating is refused (for example its deck was archived meanwhile)
- **THEN** the reason is shown and the session stays as it was

### Requirement: Undo takes back the session's retry
When an undone rating was Again and its card had been put back into the session, the retry SHALL be removed, so the session total and the progress bar's maximum return to what they were before that rating. The undone card SHALL be answered again in its original place in the session.

#### Scenario: Undo an Again
- **WHEN** card A of a 5-card session was rated Again (its retry queued 3 cards later), the user moved on, and the rating is undone
- **THEN** A is shown again as question 1, the retry is gone, and the progress text reads "Question 1 of 5"

### Requirement: Undo stops at a disputed answer
When the newest rating in the session is for an answer whose mark was disputed in the session, or a card ended unrated after its appeal, Undo rating SHALL be disabled with a visible explanation, and nothing earlier in the session can be undone.

#### Scenario: Disputed answer
- **WHEN** the user disputed card A's mark and then moved on
- **THEN** Undo rating is disabled and says that undo stops at a disputed answer, and Ctrl/⌘+Z does nothing

### Requirement: Self-rating needs an unsure mark
Self-rating an answer that has a mark SHALL be refused unless the mark's verdict is unsure, and refused while the mark has a live rating. After that rating is undone, the unsure mark MAY be self-rated again.

#### Scenario: Correct mark whose rating was undone
- **WHEN** a correct answer's rating was undone and a self-rating is asked for its mark
- **THEN** it is refused and no rating is recorded

#### Scenario: Unsure mark after undo
- **WHEN** an unsure answer's self-rating was undone and the mark is self-rated again
- **THEN** the new rating is recorded

### Requirement: Session appeal outcome uses the live rating
When an appeal closes during a session, the card's outcome in the session SHALL come from the mark's live review-log entry: neither superseded nor undone. With no live entry, the outcome before the appeal SHALL stand.

#### Scenario: Only an undone entry
- **WHEN** an appeal closes on a mark whose only review-log entry is undone
- **THEN** the session keeps the card's rating from before the appeal and does not count the outcome as changed
