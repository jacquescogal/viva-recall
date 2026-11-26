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
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all effectively active decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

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

### Requirement: Schedule replay after overturned mark
When an appeal overturns a past mark's rating, the system SHALL mark the original log entry `superseded`, write a replacement entry with the corrected rating and its original timestamp, and recompute the card's FSRS state by replaying every non-superseded entry from the card's initial state in time order.

#### Scenario: Override the most recent review
- **WHEN** the last review was rated Again and an appeal overturns it to Good
- **THEN** the card's FSRS state and due date equal what they would have been had Good been applied at that original time

#### Scenario: Override an older review
- **WHEN** an appeal overturns a review that has later reviews after it
- **THEN** all later non-superseded reviews are replayed in order on top of the corrected one, and the card's current state reflects the full corrected history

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

### Requirement: Selected decks include their subdecks
When the user selects decks for study, the due queue and a study-ahead session SHALL include the cards of every selected deck and of all decks below it, at any depth, each card once, ordered by due date as usual. A selected deck SHALL bring in only the subdecks with the same effective state as itself, and effectively archived decks SHALL never be included.

#### Scenario: Study a parent deck
- **WHEN** deck A has subdeck B, A has 2 due ready cards and B has 3, and the user studies with only A selected
- **THEN** all 5 cards are queued in due order

#### Scenario: Study ahead with a parent deck
- **WHEN** deck A has subdeck B with a card due tomorrow, and the user studies ahead to tomorrow with only A selected
- **THEN** B's card is queued

#### Scenario: Parent and subdeck both selected
- **WHEN** the user selects both A and its subdeck B
- **THEN** each of B's due cards is queued once

#### Scenario: Inactive subdeck of a selected active deck
- **WHEN** active deck A has inactive subdeck B, and the user studies with only A selected
- **THEN** A's due cards are queued and B's are not

#### Scenario: Archived subdeck of a selected deck
- **WHEN** inactive deck A has archived subdeck B, and the user studies with only A selected
- **THEN** A's due cards are queued and B's are not

### Requirement: Study session progress bar
During a study session the Study screen SHALL show a thin progress bar under the heading, spanning the card panel's width, instead of any numeric "i / N" text beside the heading. The bar SHALL fill by the cards finished out of the session total; a card is finished once its outcome (verdict-derived or self-chosen rating) is recorded. The "Studying ahead to …" badge SHALL remain. The bar SHALL use the app's theme colour tokens.

#### Scenario: Partly through a session
- **WHEN** a 12-card session is on card 3 with 2 cards finished
- **THEN** the bar is 2/12 filled and no "3 / 12" text is shown beside the heading

#### Scenario: Last card finished
- **WHEN** the last card of the session has its outcome recorded
- **THEN** the bar is full, before the session summary is shown

#### Scenario: Themes
- **WHEN** the app uses the light or the dark theme
- **THEN** the bar track, fill and popup use theme colour tokens and are legible

### Requirement: Study progress popup
Hovering the progress bar or focusing it with the keyboard SHALL show a styled popup reading "Card <current> of <total> · <left> left", where `<left>` is the number of cards not yet finished (the session total minus the cards finished), so it includes the current card until its outcome is recorded. The popup SHALL hide when the pointer leaves, when focus moves away, or when Escape is pressed.

#### Scenario: Hover or focus shows the numbers
- **WHEN** the user hovers or keyboard-focuses the bar on card 3 of a 12-card session with 2 cards finished
- **THEN** a popup reads "Card 3 of 12 · 10 left"
- **AND** it disappears when the pointer leaves or the bar loses focus

#### Scenario: Last card finished
- **WHEN** the last card of a 12-card session has its outcome recorded
- **THEN** the popup reads "Card 12 of 12 · 0 left"

#### Scenario: Escape hides the popup
- **WHEN** the popup is showing and the user presses Escape
- **THEN** the popup hides

### Requirement: Accessible study progress
The progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the session total, a current value of the cards finished, and a value text equal to the popup text. Focusing the bar SHALL NOT change the study keyboard flow: with the bar focused, the keys that act on the current card (choosing a multiple-choice option, submitting, rating) SHALL work as they do with focus in the card. The bar SHALL NOT take focus on its own.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the bar on card 3 of 12 with 2 finished
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Card 3 of 12 · 10 left"

#### Scenario: Focus stays with the card
- **WHEN** a new card is shown or a result appears
- **THEN** focus goes to the answer box, option list or action row as before, not to the bar

#### Scenario: Keys work with the bar focused
- **WHEN** a multiple-choice card is shown, the user moves focus to the bar and presses 1, then Enter
- **THEN** option 1 is chosen and the answer is submitted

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
