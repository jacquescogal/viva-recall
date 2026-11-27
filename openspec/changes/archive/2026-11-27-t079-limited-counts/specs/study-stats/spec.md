## MODIFIED Requirements

### Requirement: Time estimate
The deck view SHALL show an estimated time for the cards to study today (today's limited queue, not every due card): that count times the median answer duration of the last 50 timed reviews. Timed reviews SHALL be drawn from all decks. With fewer than 20, it SHALL use 45 seconds per card and label the figure as an estimate. Times SHALL be shown in whole minutes, with "under a minute" below one.

#### Scenario: Enough history
- **WHEN** 12 cards are due, all 12 are to study today, and the median of the last 50 timed reviews is 45 seconds
- **THEN** the deck view shows "12 to study today · 12 due · ~9 min"

#### Scenario: New user
- **WHEN** 12 cards are to study today and only 5 reviews have been timed
- **THEN** the deck view shows "~9 min", labelled as an estimate

#### Scenario: Limits hold cards back
- **WHEN** 500 cards are due, 30 are to study today and the median answer duration is 45 seconds
- **THEN** the deck view shows "30 to study today · 500 due · ~23 min"

#### Scenario: Nothing due
- **WHEN** no cards are due
- **THEN** no time estimate is shown

#### Scenario: Limits used up
- **WHEN** cards are due but the daily limits leave none to study today
- **THEN** no time estimate is shown

### Requirement: Forecast calendar
The deck view SHALL show a month calendar marking how many `ready` cards fall due on each local date. Today SHALL include every overdue card. Counts SHALL not be reduced by daily limits, which apply day by day. The calendar SHALL open on the current month, move forward and back by month, not go earlier than the current month, and hide weeks that are entirely past. The month's own days SHALL appear only in its visible weeks. Days SHALL be shaded by count relative to the busiest day shown.

#### Scenario: Local dates
- **WHEN** the user is at UTC+8 and a card is due at 20:00 UTC on 25 November
- **THEN** the card counts on 26 November

#### Scenario: Overdue cards
- **WHEN** 5 cards became due yesterday and 7 are due later today
- **THEN** today shows 12

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November's own days appear only in the weeks starting 23 and 30 November, and the remaining rows hold December and January days, muted

#### Scenario: Empty month
- **WHEN** the user moves to a month with no cards due
- **THEN** every day shows no count, and the calendar says nothing is due that month

#### Scenario: Held back today
- **WHEN** 500 cards are due today and the daily limits hold back 470 of them
- **THEN** today's cell still shows 500, and its accessible label says 470 are held back by daily limits

#### Scenario: Later days are not limited
- **WHEN** 400 cards fall due tomorrow and the review limit is 300
- **THEN** tomorrow shows 400

### Requirement: Calendar day detail
Selecting a day SHALL show its due count, its time estimate, and a count for each deck. For a future day with cards due on or before it, the detail SHALL offer to study ahead to that day, showing how many cards that session would queue and its estimate. For today, when cards are due, it SHALL point to the normal Start session, and when the daily limits hold cards back it SHALL say how many are held back by daily limits.

#### Scenario: Pick a future day
- **WHEN** the user selects Wednesday, with 7 cards due that day (4 Biology, 3 Chemistry) and 16 due before it
- **THEN** the detail shows "7 cards", a time estimate, "Biology 4 · Chemistry 3", and "Study ahead: 23 cards"

#### Scenario: Pick a quiet day
- **WHEN** the user selects a future day with no cards due on it, but cards due before it
- **THEN** the detail shows no cards for that day, and still offers to study ahead

#### Scenario: Today with cards held back
- **WHEN** the user selects today and the daily limits hold back 470 cards
- **THEN** the detail says 470 are held back by daily limits, in the same fixed-height detail area
