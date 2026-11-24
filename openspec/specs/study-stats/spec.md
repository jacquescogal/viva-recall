# study-stats Specification

## Purpose

Shows workload and progress on the Study screen: how long the due cards will take, whether recall is improving, when cards fall due, and what a finished session achieved. There are no streaks or other gamification.

## Requirements

### Requirement: Statistics follow the deck selection
Every statistic on the Study screen's deck view SHALL cover the decks selected in its deck picker, with an empty selection meaning all decks, and SHALL update when the selection changes. Only `ready` cards SHALL count towards due counts and maturity.

#### Scenario: Narrow to one deck
- **WHEN** the user changes the selection from all decks to "Biology"
- **THEN** the time estimate, progress figures and calendar show only Biology cards

### Requirement: Counted reviews
Progress statistics SHALL count each review once, using its current rating. An entry replaced by another entry (an Easy upgrade or an appeal overturn) SHALL NOT be counted, but its replacement SHALL be. Reviews retired by a schedule reset SHALL still be counted, because they happened.

#### Scenario: Easy upgrade
- **WHEN** a review was rated Good and then upgraded to Easy
- **THEN** it counts as one review, rated Easy

#### Scenario: Schedule reset
- **WHEN** a card's schedule was reset after five reviews
- **THEN** those five reviews still count towards retention

### Requirement: Time estimate
The deck view SHALL show an estimated time for the due cards: the count times the median answer duration of the last 50 timed reviews. Timed reviews SHALL be drawn from all decks. With fewer than 20, it SHALL use 45 seconds per card and label the figure as an estimate. Times SHALL be shown in whole minutes, with "under a minute" below one.

#### Scenario: Enough history
- **WHEN** 12 cards are due and the median of the last 50 timed reviews is 45 seconds
- **THEN** the deck view shows "12 due · ~9 min"

#### Scenario: New user
- **WHEN** 12 cards are due and only 5 reviews have been timed
- **THEN** the deck view shows "~9 min", labelled as an estimate

#### Scenario: Nothing due
- **WHEN** no cards are due
- **THEN** no time estimate is shown

### Requirement: Retention
The deck view SHALL show retention over the last 30 days: the share of counted reviews of cards in FSRS review state that were rated Hard, Good or Easy. It SHALL show what share of those reviews were auto-marked, and a trend across the 30 days of 7-day rolling retention. With fewer than 10 such reviews, it SHALL say there is not enough data yet.

#### Scenario: Mixed sources
- **WHEN** the last 30 days hold 40 reviews of review-state cards, 30 recalled, 32 auto-marked and 8 self- or manually rated
- **THEN** retention shows 75%, with 80% auto-marked

#### Scenario: New and learning cards excluded
- **WHEN** a card is answered for the first time, or while still in its learning steps
- **THEN** that review does not count towards retention

#### Scenario: Too little data
- **WHEN** only 6 reviews of review-state cards fall in the last 30 days
- **THEN** retention reads "not enough data yet" instead of a percentage

### Requirement: Mature cards
The deck view SHALL show how many `ready` cards are mature, meaning their FSRS stability is at least 21 days, and how that count changed over the last 30 days, from each card's state at the end of each day.

#### Scenario: Card matures
- **WHEN** a review raises a card's stability from 15 to 30 days
- **THEN** the mature count rises by one, and the trend shows the rise on that day

### Requirement: Forecast calendar
The deck view SHALL show a month calendar marking how many `ready` cards fall due on each local date. Today SHALL include every overdue card. The calendar SHALL open on the current month, move forward and back by month, not go earlier than the current month, and hide weeks that are entirely past. Days SHALL be shaded by count relative to the busiest day shown.

#### Scenario: Local dates
- **WHEN** the user is at UTC+8 and a card is due at 20:00 UTC on 25 November
- **THEN** the card counts on 26 November

#### Scenario: Overdue cards
- **WHEN** 5 cards became due yesterday and 7 are due later today
- **THEN** today shows 12

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November shows only the weeks starting 23 and 30 November

#### Scenario: Empty month
- **WHEN** the user moves to a month with no cards due
- **THEN** every day shows no count, and the calendar says nothing is due that month

### Requirement: Calendar day detail
Selecting a day SHALL show its due count, its time estimate, and a count for each deck. For a future day with cards due on or before it, the detail SHALL offer to study ahead to that day, showing how many cards that session would queue and its estimate. For today, when cards are due, it SHALL point to the normal Start session.

#### Scenario: Pick a future day
- **WHEN** the user selects Wednesday, with 7 cards due that day (4 Biology, 3 Chemistry) and 16 due before it
- **THEN** the detail shows "7 cards", a time estimate, "Biology 4 · Chemistry 3", and "Study ahead: 23 cards"

#### Scenario: Pick a quiet day
- **WHEN** the user selects a future day with no cards due on it, but cards due before it
- **THEN** the detail shows no cards for that day, and still offers to study ahead

### Requirement: Keyboard calendar
The calendar SHALL be usable from the keyboard: arrow keys move between days once a day has focus, Enter or Space selects the focused day, and the study-ahead action is a button reachable with Tab. With nothing focused, Enter SHALL still start the normal session.

#### Scenario: Arrow to a day
- **WHEN** today has focus and the user presses → twice, then Enter
- **THEN** the day after tomorrow is selected and its detail is shown

### Requirement: Session summary
When a session with at least one card ends, the Study screen SHALL show a summary: cards reviewed and time taken; recalled vs missed by final rating; for auto-marked answers, correct, wrong and unsure counts, with wrong split by reason; disputes opened and how many changed the outcome; and cards due tomorrow and in the next 7 days. A session with no cards SHALL still say nothing is due.

#### Scenario: Mixed session
- **WHEN** a session of 12 cards ends with 9 recalled and 3 missed, 2 of the misses incomplete and 1 a misconception
- **THEN** the summary shows 12 reviewed, 9 recalled, 3 missed, "2 incomplete · 1 misconception", and the time taken

#### Scenario: Appeal changes an outcome
- **WHEN** a wrong verdict is disputed during the session and the appeal changes the rating to Good
- **THEN** the summary counts that card as recalled, and shows 1 dispute with 1 changed outcome

#### Scenario: Study-ahead session
- **WHEN** a study-ahead session ends
- **THEN** the summary is shown the same way, and its "due next" figures reflect the rescheduled cards

### Requirement: Missed questions list
The session summary SHALL list the questions whose final rating was Again, in the order they were studied. Selecting one SHALL open that card's detail.

#### Scenario: Review a miss
- **WHEN** the summary lists "What does QE do to yields?" and the user selects it
- **THEN** the card detail screen for that card opens

#### Scenario: Clean session
- **WHEN** every card in the session was recalled
- **THEN** no missed list is shown

### Requirement: Statistics include subdecks
Statistics for a selected deck SHALL cover that deck and all decks below it, at any depth: the due count, counted reviews, retention, maturity, the forecast calendar and the due-tomorrow and due-this-week figures.

#### Scenario: Stats for a parent deck
- **WHEN** deck A has subdeck B, B's cards have counted reviews and future due dates, and stats are shown for A only
- **THEN** counted reviews, retention and the forecast include B's cards

#### Scenario: Due next for a parent deck
- **WHEN** a card in subdeck B is due tomorrow and only its parent A is selected
- **THEN** the due-tomorrow figure counts it
