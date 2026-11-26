## MODIFIED Requirements

### Requirement: Jump to next due date
The forecast calendar SHALL offer a "Next due →" button that jumps to the month containing the next local date with `ready` cards due after the viewed month, or after today when the current month is shown. The jump SHALL select that day and move keyboard focus to the day detail's "Study ahead" button, which starts the study-ahead session. Choosing the selected day again SHALL not start a session. When nothing is due later, the button SHALL be disabled with a label saying so.

#### Scenario: Next cards months away
- **WHEN** today is 23 November, the next cards are due on 18 February, and the user presses "Next due →"
- **THEN** the calendar shows February with 18 February selected and its "Study ahead" button focused, and pressing that button starts a study-ahead session to 18 February

#### Scenario: From a future month
- **WHEN** the user is viewing December, cards are due on 3 December and 10 January, and presses "Next due →"
- **THEN** the calendar shows January with 10 January selected

#### Scenario: Choosing the day again
- **WHEN** after the jump the user clicks the selected day again
- **THEN** the day stays selected and no session starts

#### Scenario: Nothing due later
- **WHEN** no cards are due after the viewed month
- **THEN** the button is disabled and reads "Nothing due later", with the tooltip "Nothing is due after" the viewed month (or today)

#### Scenario: Keyboard
- **WHEN** the user tabs to "Next due →" and presses Enter, then Enter again
- **THEN** the "Study ahead" button gets focus, and the second Enter starts the study-ahead session

## ADDED Requirements

### Requirement: Constant forecast panel size
The Forecast panel SHALL keep the same size across months, selections and loading. The "Next due →" button SHALL keep one width whether enabled, disabled or loading. The selected-day detail area SHALL always be shown, at a fixed height sized for its largest state, and SHALL be blank, with no placeholder text, when no day is selected.

#### Scenario: Selecting a day
- **WHEN** no day is selected and the user selects a future day with cards due, then today
- **THEN** the detail area has the same height in all three states

#### Scenario: Nothing selected
- **WHEN** no day is selected
- **THEN** the detail area shows no text but keeps its height

#### Scenario: Next due becomes unavailable
- **WHEN** the user moves from a month with later cards to one with none
- **THEN** the button changes to "Nothing due later" without changing width

#### Scenario: Loading
- **WHEN** a month is loading
- **THEN** the header controls and the detail area take the same space as once loaded
