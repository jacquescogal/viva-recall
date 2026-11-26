## MODIFIED Requirements

### Requirement: Forecast calendar
The deck view SHALL show a month calendar marking how many `ready` cards fall due on each local date. Today SHALL include every overdue card. The calendar SHALL open on the current month, move forward and back by month, not go earlier than the current month, and hide weeks that are entirely past. The month's own days SHALL appear only in its visible weeks. Days SHALL be shaded by count relative to the busiest day shown.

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

### Requirement: Fixed calendar height
The forecast calendar SHALL always lay out 6 consecutive week rows, starting with the month's first visible week, so its height is the same for every month. Days of the adjacent months that fall in those rows SHALL show their day numbers, muted, distinguishable from the month's own days in light and dark themes, and SHALL be inert: not selectable, not in the tab order and without a due count. While a month is loading, it SHALL keep its header and the same 6-row footprint instead of collapsing.

#### Scenario: Months of different lengths
- **WHEN** the user views months spanning 4, 5 and 6 weeks, such as February 2027, December 2026 and August 2027
- **THEN** each shows 6 week rows and the calendar's height does not change

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November shows the weeks starting 23 and 30 November, followed by the weeks starting 7, 14, 21 and 28 December, whose days (and 1–6 December) are shown muted

#### Scenario: Short month
- **WHEN** the user views February 2027, which spans the 4 weeks from 1 to 28 February
- **THEN** the last 2 rows show 1–14 March, muted, instead of blank space

#### Scenario: Clicking an adjacent month's day
- **WHEN** the user clicks a muted December day while viewing November
- **THEN** nothing is selected, the day detail stays as it was and the calendar stays on November

#### Scenario: Loading a month
- **WHEN** the user moves to another month and its counts are still loading
- **THEN** the calendar keeps its header and a 6-row grid instead of collapsing

### Requirement: Constant study history panel size
The Study history panel SHALL keep the same size whatever the data, selection or theme: a 26 × 7 heatmap grid whose size depends only on the panel's width, one streak line and a fixed-height deck list that scrolls when long. While loading it SHALL keep the same footprint. Its heatmap steps SHALL be distinguishable from each other and from the panel background in light and dark themes.

#### Scenario: Loading and loaded
- **WHEN** the panel loads, then shows a selection with many decks, then one with none
- **THEN** the heatmap grid and the deck list area keep the same size in each state

## ADDED Requirements

### Requirement: Forecast calendar uses the panel width
The forecast calendar grid SHALL span the Forecast panel's content width, its 7 day columns sharing that width equally, without making the Study screen scroll horizontally at a 1280×800 window. "Next due →", the day detail area and keyboard navigation SHALL behave as before.

#### Scenario: Wide panel
- **WHEN** the Study screen is shown in a 1280×800 window
- **THEN** the forecast grid is as wide as the Forecast panel's content area and the screen has no horizontal scroll

#### Scenario: Next due and day detail unchanged
- **WHEN** the user presses "Next due →" and then selects another day
- **THEN** the calendar jumps to and selects the next day with cards due, and the day detail shows each selected day in the same fixed-height area as before

### Requirement: Heatmap scales to the panel width
The study history heatmap SHALL scale its 26 × 7 grid to the Study history panel's content width, with square cells sized from that width between a minimum and a maximum size, and the month labels aligned with its week columns. At a 1280×800 window it SHALL span at least 70% of the panel's content width. Its size SHALL not depend on the data or on loading.

#### Scenario: Default window
- **WHEN** the Study history panel is shown in a 1280×800 window
- **THEN** the heatmap spans at least 70% of the panel's content width, every cell is square, and the screen has no horizontal scroll

#### Scenario: Loading and loaded at the same width
- **WHEN** the panel loads and then shows its data
- **THEN** the heatmap has the same width and height in both states
