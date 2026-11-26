## MODIFIED Requirements

### Requirement: Study history heatmap
The Study screen's deck view SHALL show a Study history panel directly under the forecast, with a heatmap of one cell per local date from the 1st of the month 5 months before today's through today. Days after today SHALL be blank and today SHALL be outlined. Each day SHALL be shaded by its counted reviews relative to the busiest day shown, in 4 steps plus empty. Hovering a day SHALL show its date and review count. Local dates SHALL use the forecast's time zone handling.

#### Scenario: Months of reviews
- **WHEN** the user has reviewed cards on various days over the last several months and today is Monday 23 November 2026
- **THEN** the heatmap shows one cell for each local day from 1 June through 23 November, shaded by that day's review count, and hovering a day with 5 reviews on Monday 23 November shows "Mon 23 Nov: 5 reviews"

#### Scenario: Today and later days
- **WHEN** today is 23 November
- **THEN** the 23 November cell is outlined and the cells for 24–30 November are blank

#### Scenario: Local dates
- **WHEN** the user is at UTC+8 and a review happened at 20:00 UTC on 22 November
- **THEN** it counts on 23 November

### Requirement: Constant study history panel size
The Study history panel SHALL keep the same size whatever the data, selection or theme: the same month blocks, each a fixed 7 rows tall with a size that depends only on the panel's width and the month's calendar, one streak line and a fixed-height deck list that scrolls when long. While loading it SHALL show the same month blocks with the same footprint. Its heatmap steps SHALL be distinguishable from each other and from the panel background in light and dark themes.

#### Scenario: Loading and loaded
- **WHEN** the panel loads, then shows a selection with many decks, then one with none
- **THEN** the month blocks and the deck list area keep the same size in each state

### Requirement: Heatmap scales to the panel width
The study history month blocks SHALL size their square cells from the Study history panel's content width, between a minimum and a maximum size, so that the blocks fit within the panel. At a 1280×800 window the 6 blocks SHALL fit in one row within the panel, with square cells and no horizontal scroll; only when they can't fit SHALL they wrap to further rows. Their size SHALL not depend on the data or on loading.

#### Scenario: Default window
- **WHEN** the Study history panel is shown in a 1280×800 window
- **THEN** the 6 month blocks sit within the panel's content width, every block is bordered, every cell is square, and the screen has no horizontal scroll

#### Scenario: Loading and loaded at the same width
- **WHEN** the panel loads and then shows its data
- **THEN** the month blocks have the same width and height in both states

## ADDED Requirements

### Requirement: Study history month blocks
The study history heatmap SHALL be grouped into one block per month, oldest first, laid out in a row. Each block SHALL show the month's name above a calendar-shaped grid of week columns and 7 Monday-first weekday rows, one cell per day of that month, inside a thin rounded border. Cells before the 1st and after the month's last day SHALL be blank.

#### Scenario: Six labelled blocks
- **WHEN** today is Monday 23 November 2026
- **THEN** the heatmap shows 6 bordered blocks labelled Jun, Jul, Aug, Sep, Oct and Nov, in that order

#### Scenario: Monday-first block
- **WHEN** the heatmap shows June 2026, whose 1st is a Monday, and November 2026, whose 1st is a Sunday
- **THEN** June 1 is in the first row of June's first week column, and November 1 is in the last row of November's first week column, with the six cells above it blank
