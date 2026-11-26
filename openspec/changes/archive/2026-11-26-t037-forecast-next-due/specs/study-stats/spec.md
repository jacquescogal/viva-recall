## ADDED Requirements

### Requirement: Fixed calendar height
The forecast calendar SHALL always lay out 6 week rows, padding with blank cells after the month's visible weeks, so its height is the same for every month. While a month is loading, it SHALL keep its header and the same 6-row footprint instead of collapsing.

#### Scenario: Months of different lengths
- **WHEN** the user views months spanning 4, 5 and 6 weeks, such as February 2027, December 2026 and August 2027
- **THEN** each shows 6 week rows and the calendar's height does not change

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November shows the weeks starting 23 and 30 November, followed by 4 blank rows

#### Scenario: Loading a month
- **WHEN** the user moves to another month and its counts are still loading
- **THEN** the calendar keeps its header and a 6-row grid instead of collapsing

### Requirement: Jump to next due date
The forecast calendar SHALL offer a "Next due →" button that jumps to the month containing the next local date with `ready` cards due after the viewed month, or after today when the current month is shown. The jump SHALL select that day and move keyboard focus to it, and choosing that day again SHALL start a study-ahead session to it. When nothing is due later, the button SHALL be disabled with a label saying so.

#### Scenario: Next cards months away
- **WHEN** today is 23 November, the next cards are due on 18 February, and the user presses "Next due →"
- **THEN** the calendar shows February with 18 February selected and focused, and choosing it starts a study-ahead session to 18 February

#### Scenario: From a future month
- **WHEN** the user is viewing December, cards are due on 3 December and 10 January, and presses "Next due →"
- **THEN** the calendar shows January with 10 January focused

#### Scenario: Nothing due later
- **WHEN** no cards are due after the viewed month
- **THEN** "Next due →" is disabled and labelled as nothing due later

#### Scenario: Keyboard
- **WHEN** the user tabs to "Next due →" and presses Enter, then Enter again
- **THEN** the next due day gets focus, and the second Enter starts the study-ahead session

### Requirement: Next due date follows deck states
The next due date SHALL be computed from the same decks, deck states and time zone as the rest of the forecast, so cards in decks the forecast leaves out do not count.

#### Scenario: Archived and inactive decks
- **WHEN** the selection is empty, an inactive deck has cards due in January, an archived deck has cards due in December, and active decks have nothing due after today
- **THEN** there is no next due date

#### Scenario: Chosen inactive deck
- **WHEN** the user selects the inactive deck with cards due in January
- **THEN** the next due date is that January day, as the forecast counts those cards too
