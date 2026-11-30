# review-scheduling

## Purpose

FSRS scheduling of ready cards: the due queue, verdict-to-rating mapping, manual self-rating, the append-only review log and schedule replay.

## Requirements

### Requirement: FSRS scheduling
The system SHALL schedule every `ready` card with FSRS, using the `ts-fsrs` library with the library's default weights and short-term steps, and with the card's scheduling parameters (desired retention, maximum interval and fuzz) resolved at each rating as defined in **Scheduling settings** and **Deck desired retention**. A new card SHALL start due immediately.

#### Scenario: New card
- **WHEN** a card first becomes `ready`
- **THEN** it gets a new FSRS card state with its due date set to now

#### Scenario: Lower retention gives longer intervals
- **WHEN** global retention is 0.9, deck "Bio" overrides it with 0.8, and the same new card state is rated Good twice, once in Bio and once in a deck without an override
- **THEN** the interval after the second rating is longer in Bio

### Requirement: Due queue
A study session SHALL include only cards that are `ready`, not suspended, and due (due date ≤ now, and any burial ended) in the selected deck(s), ordered by due date, within the daily limits. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all effectively active decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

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

#### Scenario: Suspended and buried cards left out
- **WHEN** a deck has three due ready cards, one suspended and one buried today
- **THEN** only the third card is queued, and the deck's due count is 1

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

### Requirement: Self-rating of self-marked cards
For cards with self-marking on, the system SHALL show the user's answer next to the card's answer key and ask the user to choose Again, Hard, Good, or Easy. The chosen rating SHALL go to FSRS directly.

#### Scenario: Self-marked card review
- **WHEN** the user answers a self-marked card and picks Hard
- **THEN** FSRS applies Hard and no marker call is made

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
When an appeal overturns a past mark's rating, the system SHALL mark the original log entry `superseded`, write a replacement entry with the corrected rating and its original timestamp, and recompute the card's FSRS state by replaying every live entry (neither superseded nor undone) from the card's initial state in time order, using the card's scheduling parameters as they are at replay time.

#### Scenario: Override the most recent review
- **WHEN** the last review was rated Again and an appeal overturns it to Good
- **THEN** the card's FSRS state and due date equal what they would have been had Good been applied at that original time

#### Scenario: Override an older review
- **WHEN** an appeal overturns a review that has later reviews after it
- **THEN** all later live reviews are replayed in order on top of the corrected one, and the card's current state reflects the full corrected history

#### Scenario: Undone entries are not replayed
- **WHEN** an appeal overturns a review and the card has an undone entry
- **THEN** the undone entry is left out of the replay and stays undone

#### Scenario: Replay is deterministic with fuzz on
- **WHEN** fuzz is on and the same live history is replayed twice with the same parameters
- **THEN** both replays give identical states and due dates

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

### Requirement: Answer timing
The system SHALL time each study answer from when the question is shown until the result is shown, including marking time. The time SHALL be stored with the answer's mark, if any, and copied to every review-log entry for that answer, including ratings applied later by self-rating or an appeal. Time spent choosing a self-rating SHALL NOT be counted.

#### Scenario: Auto-marked answer
- **WHEN** the question has been shown for 30 seconds before submit and marking takes 2 seconds
- **THEN** the mark and its review-log entry both record about 32 seconds

#### Scenario: Unsure answer rated later
- **WHEN** an unsure answer took 25 seconds, and the user then spends 10 seconds before self-rating it
- **THEN** the review-log entry records about 25 seconds

#### Scenario: Self-marked card
- **WHEN** a self-marked card's question is shown for 20 seconds before submit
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
- **THEN** the bar track, fill and the text beside the bar use theme colour tokens and are legible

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
Each time a card is put back into the session, the session total SHALL grow by one. The progress bar's maximum, the text beside it and its value text SHALL use the grown total, and the cards finished SHALL count every finished entry, so the fill MAY step back slightly when a card is put back.

#### Scenario: Total after a retry
- **WHEN** card 1 of a 5-card session is marked wrong and the user moves on
- **THEN** the progress bar's maximum is 6 and the text beside it reads "Question 2 of 6"

### Requirement: Retry badge
A card shown again because it was missed earlier in the session SHALL carry a small "Retry" badge on its card. A card shown for the first time SHALL NOT.

#### Scenario: Badge on the retry
- **WHEN** a missed card comes back in the session
- **THEN** its card shows a "Retry" badge, and first-time cards show none

### Requirement: Study progress text
The Study progress bar SHALL have the always-visible text "Question <current> of <total>" on its right, where `<current>` is the position of the card shown in the session queue and `<total>` is the session total. Hovering or focusing near the bar SHALL NOT show a popup.

#### Scenario: Text beside the bar
- **WHEN** a 12-card session is on card 3 with 2 cards finished
- **THEN** "Question 3 of 12" is shown to the right of the 2/12-filled bar

#### Scenario: No popup on hover
- **WHEN** the user hovers the bar
- **THEN** no popup or tooltip appears

### Requirement: Accessible study progress tracker
The Study progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the session total, a current value of the cards finished, and a value text equal to the visible text "Question <current> of <total>". The bar SHALL NOT be focusable and SHALL NOT take focus, so number keys, Enter and rating keys act on the current card as before.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the bar on card 3 of 12 with 2 finished
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Question 3 of 12"

#### Scenario: Focus stays with the card
- **WHEN** a new card is shown or a result appears
- **THEN** focus goes to the answer box, option list or action row as before, not to the bar

#### Scenario: Bar is not a tab stop
- **WHEN** a multiple-choice card is shown with focus on the option list and the user presses Shift+Tab
- **THEN** focus does not land on the progress bar

#### Scenario: Keyboard flow unchanged
- **WHEN** a multiple-choice card is shown and the user presses 1, then Enter
- **THEN** option 1 is chosen and the answer is submitted, and the result's rating and Next keys work as before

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

### Requirement: Undo the last rating in a study session
The Study screen SHALL keep the ratings recorded in the current session, newest last, cleared when a session starts. An "Undo last answer" control, shown during a session and on its summary, SHALL undo the newest one and show that card again unanswered, with focus in its answer box or option list. Repeated undo SHALL walk back newest first. After an Easy upgrade the replacement rating SHALL be the one undone.

#### Scenario: Undo a card already left
- **WHEN** card A was rated Good, card B is shown unanswered, and the user chooses Undo last answer
- **THEN** the system undoes A's rating, A is shown unanswered with focus in its answer box, and once the session ends the summary lists A once

#### Scenario: Undo the card on screen
- **WHEN** the current card's rating is recorded and its result is shown
- **THEN** Undo last answer undoes it and the same card is shown unanswered

#### Scenario: Newest first
- **WHEN** cards A, B and C were rated and Undo last answer is chosen three times
- **THEN** C's, then B's, then A's ratings are undone, and A is shown

#### Scenario: From the summary
- **WHEN** the session summary is shown and the user chooses Undo last answer
- **THEN** the last card's rating is undone and that card is shown unanswered

#### Scenario: Easy upgrade
- **WHEN** a correct answer was upgraded with "That was easy" and then undone
- **THEN** undo is asked for the Easy rating that replaced the Good one, and the card returns to its state before that review

#### Scenario: Nothing to undo
- **WHEN** a session has just started
- **THEN** Undo last answer is shown disabled

#### Scenario: Refused by the system
- **WHEN** undo of the newest rating is refused (for example its deck was archived meanwhile)
- **THEN** the reason is shown and the session stays as it was

### Requirement: Undo takes back the session's retry
When an undone rating was Again and its card had been put back into the session, the retry SHALL be removed, so the session total and the progress bar's maximum return to what they were before that rating. The undone card SHALL be answered again in its original place in the session.

#### Scenario: Undo an Again
- **WHEN** card A of a 5-card session was rated Again (its retry queued 3 cards later), the user moved on, and the rating is undone
- **THEN** A is shown again as question 1, the retry is gone, and the progress text reads "Question 1 of 5"

### Requirement: Undo stops at a disputed answer
When the newest rating in the session is for an answer whose mark was disputed in the session, or a card ended unrated after its appeal, Undo last answer SHALL be disabled with a visible explanation, and nothing earlier in the session can be undone.

#### Scenario: Disputed answer
- **WHEN** the user disputed card A's mark and then moved on
- **THEN** Undo last answer is disabled and says that undo stops at a disputed answer, and Ctrl/⌘+Z does nothing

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

### Requirement: Scheduling settings
The system SHALL keep global scheduling settings: desired retention (default 0.9, 0.70–0.97), maximum interval in days (default 36500, 1–36500) and fuzz (default on). Fuzz SHALL spread intervals of 3 days or more slightly, seeded from the card's state and review time; shorter ones are never fuzzed. No interval SHALL exceed the maximum. A save without these settings SHALL keep the stored ones. A change SHALL apply from each card's next rating; existing due dates SHALL stay unchanged.

#### Scenario: Defaults
- **WHEN** no scheduling settings were ever saved
- **THEN** desired retention is 0.9, the maximum interval is 36500 days and fuzz is on

#### Scenario: Maximum interval caps a review
- **WHEN** the maximum interval is 30 days and a mature card is rated Easy
- **THEN** its next due date is at most 30 days after the review

#### Scenario: Retention change is future-only
- **WHEN** global retention changes from 0.9 to 0.85
- **THEN** every card's due date stays as it was until that card's next rating, which uses 0.85

#### Scenario: Out-of-range stored values
- **WHEN** the stored settings hold a retention or maximum interval outside its range
- **THEN** the value used is clamped to the range

#### Scenario: Short intervals are not fuzzed
- **WHEN** fuzz is on and a rating gives an interval of 1 or 2 days
- **THEN** the interval is exactly that many days

### Requirement: Deck desired retention
A deck SHALL optionally override the desired retention (0.70–0.97); clearing it SHALL make the deck inherit again. A card SHALL use the override of its own deck, else of the nearest ancestor deck with one, else the global setting. Setting a value outside the range or on a missing deck SHALL be refused, changing nothing.

#### Scenario: Subdeck inherits its parent's override
- **WHEN** subdeck "Cell" has no override and its parent "Bio" overrides retention with 0.8
- **THEN** Cell's cards are scheduled with 0.8

#### Scenario: Subdeck's own override wins
- **WHEN** "Cell" overrides retention with 0.95 under "Bio" at 0.8
- **THEN** Cell's cards are scheduled with 0.95

#### Scenario: Clearing an override
- **WHEN** Bio's override is cleared
- **THEN** Bio's and Cell's cards use the global retention again

#### Scenario: Out-of-range override refused
- **WHEN** an override of 0.5 is set
- **THEN** it is refused and the deck keeps its previous value

### Requirement: Inherited deck retention
The system SHALL tell what desired retention a deck inherits when it has no override of its own: the override of its nearest ancestor deck that has one, naming that deck, else the global setting. This SHALL follow the same rule the scheduler uses for the deck's cards.

#### Scenario: Inherits from an ancestor
- **WHEN** "Cell" is under "Bio", Bio overrides retention with 0.8 and the global setting is 0.9
- **THEN** Cell inherits 0.8 from Bio

#### Scenario: Inherits the global setting
- **WHEN** neither a deck nor any ancestor overrides retention and the global setting is 0.85
- **THEN** the deck inherits 0.85 from the global setting

#### Scenario: Own override ignored
- **WHEN** "Bio" itself overrides retention with 0.8 and has no ancestor with one
- **THEN** Bio inherits the global setting

### Requirement: Replaying imported review history
The system SHALL replay a package card's review log through its FSRS scheduler in time order from an empty state at
the first answer: only answers (button 1-4 of a learning, review, relearning or filtered entry) are replayed, manual
reschedules and other entries skipped; scheduler-v1 learning and relearning buttons 2 and 3 become Good and Easy.
Each replayed entry SHALL carry its states before and after, its time and its answer time capped at 5 minutes.

#### Scenario: Three answers on three days
- **GIVEN** a review log of Again, Good and Good on three days
- **WHEN** it is replayed
- **THEN** there are three entries, each entry's state after is the next entry's state before, and the final due
  date is after the last answer

#### Scenario: Replay is deterministic
- **WHEN** the same review log is replayed twice with the same parameters, fuzz on
- **THEN** both replays give identical entries and final state

#### Scenario: Entries that are not answers
- **GIVEN** a review log with a manual reschedule, an entry with button 0 and an entry of an unknown type
- **WHEN** it is replayed
- **THEN** none of them is replayed

#### Scenario: Older scheduler learning answers
- **GIVEN** a scheduler-v1 collection's learning entries with buttons 2 and 3
- **WHEN** they are replayed
- **THEN** they are replayed as Good and Easy

### Requirement: Imported review-log entries
Review-log entries brought in by a package import SHALL have the source 'imported' and no mark. Undo, Easy upgrades
and appeal overrides SHALL refuse them with a readable error; statistics, retention, the study history and leech
status SHALL count them like other reviews. Upgrading the database SHALL keep every existing review-log entry and
still accept every existing source.

#### Scenario: Undo of an imported entry refused
- **WHEN** undo is asked for an imported entry
- **THEN** it is refused with a readable error and the card and log are unchanged

#### Scenario: Imported reviews counted
- **GIVEN** a card whose imported history has reviews in the last 30 days
- **WHEN** the study statistics are read
- **THEN** those reviews are counted

#### Scenario: Database upgrade keeps the log
- **GIVEN** a database whose review log holds entries of every existing source
- **WHEN** it is upgraded
- **THEN** every entry is kept unchanged with its indexes, every existing source is still accepted, 'imported' is
  accepted and an unknown source is refused

### Requirement: A rating changes only the rated card
A study rating (an automatically marked or multiple-choice answer, a manual rating, a self rating or an Easy upgrade) and its undo SHALL change the schedule, burial and review log of the rated card only; no other card SHALL be buried, unburied or deferred because of it. A rating's result SHALL not list other cards. Submitting an answer, a manual rating and a self rating MAY still be sent a trailing timezone offset, which SHALL be ignored.

#### Scenario: Undo touches only the rated card
- **GIVEN** two due free-text cards in one deck, one of them buried by hand until tomorrow
- **WHEN** the other card is rated Good and the rating is undone
- **THEN** the rated card's schedule returns to its state before, and the buried card stays buried until tomorrow with its schedule unchanged

#### Scenario: Rating buries nothing
- **GIVEN** two cards in one deck that are both due today
- **WHEN** one of them is rated
- **THEN** the other is still due today and not buried

#### Scenario: Every due card is queued
- **GIVEN** cards with the same question and answer swapped, both due now
- **WHEN** today's queue is built
- **THEN** both are queued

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
